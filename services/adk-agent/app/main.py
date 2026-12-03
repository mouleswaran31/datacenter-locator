from contextlib import asynccontextmanager
import hmac
from typing import Any, AsyncIterator

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.agents.coordinator import (
    GeminiNotConfiguredError,
    InvestigationCoordinator,
    InvestigationTimeoutError,
)
from app.config import Settings, get_settings
from app.schemas.investigation import (
    ApiErrorBody,
    ApiErrorResponse,
    ErrorDetailItem,
    InvestigationRequest,
    InvestigationResponse,
)
from app.tools.gridatlas_client import GridAtlasNotFoundError, GridAtlasUpstreamError


def get_client_ip(request: Request) -> str:
    """Resolve client IP honoring X-Forwarded-For behind Cloud Run / reverse proxies when enabled."""
    settings = getattr(request.app.state, "settings", None) or get_settings()
    if settings.trust_proxy_headers:
        forwarded_for = request.headers.get("x-forwarded-for", "").strip()
        if forwarded_for:
            first_hop = forwarded_for.split(",")[0].strip()
            if first_hop:
                return first_hop
    return get_remote_address(request)


def _error_response(
    status_code: int,
    code: str,
    message: str,
    details: list[ErrorDetailItem] | None = None,
) -> JSONResponse:
    body = ApiErrorResponse(
        error=ApiErrorBody(code=code, message=message, details=details),
    ).model_dump(by_alias=True, exclude_none=True)
    return JSONResponse(status_code=status_code, content=body)


def create_app(
    settings_override: Settings | None = None,
    coordinator_override: Any = None,
) -> FastAPI:
    """Application factory for GridAtlas ADK Multi-Agent Investigation API."""
    settings = settings_override or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        application.state.settings = settings
        yield

    application = FastAPI(
        title="GridAtlas Google ADK Multi-Agent Service",
        version="0.1.0",
        description="Google ADK + Gemini multi-agent due-diligence backend for GridAtlas.",
        lifespan=lifespan,
    )
    application.state.settings = settings
    application.state.coordinator_override = coordinator_override

    limiter = Limiter(key_func=get_client_ip)
    application.state.limiter = limiter

    allowed_origins = settings.cors_origin_list()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-API-Key", "Accept"],
    )

    @application.exception_handler(RateLimitExceeded)
    async def _rate_limit_handler(_request: Request, _exc: RateLimitExceeded) -> JSONResponse:
        return _error_response(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "rate_limit_exceeded",
            "Rate limit exceeded for AI investigations. Please retry shortly.",
        )

    @application.exception_handler(RequestValidationError)
    async def _validation_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        details = [
            ErrorDetailItem(
                field=".".join(str(part) for part in err.get("loc", ())),
                message=str(err.get("msg", "Invalid value")),
                code=str(err.get("type", "value_error")),
            )
            for err in exc.errors()
        ]
        return _error_response(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "validation_error",
            "Investigation request failed schema validation.",
            details=details,
        )

    @application.exception_handler(HTTPException)
    async def _http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        if isinstance(exc.detail, dict) and "code" in exc.detail and "message" in exc.detail:
            return _error_response(
                exc.status_code,
                str(exc.detail["code"]),
                str(exc.detail["message"]),
            )
        return _error_response(
            exc.status_code,
            "http_error",
            str(exc.detail),
        )

    async def verify_api_key(
        request: Request,
        x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    ) -> None:
        cfg: Settings = request.app.state.settings
        expected_key = cfg.adk_api_key.strip()
        if not expected_key:
            if cfg.environment == "production":
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={
                        "code": "adk_auth_not_configured",
                        "message": "ADK_API_KEY must be configured in production.",
                    },
                )
            return
        if not x_api_key or not hmac.compare_digest(x_api_key.strip(), expected_key):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Missing or invalid X-API-Key header.",
                },
            )

    def get_coordinator(request: Request) -> InvestigationCoordinator:
        override = getattr(request.app.state, "coordinator_override", None)
        if override is not None:
            return override
        return InvestigationCoordinator(settings=request.app.state.settings)

    def _dynamic_limit() -> str:
        return f"{settings.rate_limit_per_minute}/minute"

    @application.get("/health")
    async def health_check(request: Request) -> dict[str, Any]:
        cfg: Settings = request.app.state.settings
        return {
            "status": "ok",
            "service": "gridatlas-adk-agent",
            "environment": cfg.environment,
            "geminiConfigured": bool(cfg.gemini_api_key.strip()),
            "geeConfigured": bool(
                cfg.gee_project.strip() and cfg.google_application_credentials.strip()
            ),
            "gridatlasApiUrl": cfg.gridatlas_api_url,
        }

    @application.post(
        "/api/v1/investigate",
        response_model=InvestigationResponse,
        dependencies=[Depends(verify_api_key)],
    )
    @limiter.limit(_dynamic_limit)
    async def investigate_site(
        request: Request,
        payload: InvestigationRequest,
        coordinator: InvestigationCoordinator = Depends(get_coordinator),
    ) -> JSONResponse:
        del request  # required by slowapi decorator signature
        try:
            report = await coordinator.investigate(payload)
        except GeminiNotConfiguredError as exc:
            return _error_response(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "gemini_not_configured",
                str(exc),
            )
        except GridAtlasNotFoundError as exc:
            return _error_response(
                status.HTTP_404_NOT_FOUND,
                "site_not_found",
                str(exc),
            )
        except InvestigationTimeoutError as exc:
            return _error_response(
                status.HTTP_504_GATEWAY_TIMEOUT,
                "investigation_timeout",
                str(exc),
            )
        except GridAtlasUpstreamError as exc:
            return _error_response(
                status.HTTP_502_BAD_GATEWAY,
                "gridatlas_upstream_error",
                str(exc),
            )

        body = InvestigationResponse(data=report).model_dump(by_alias=True)
        return JSONResponse(status_code=status.HTTP_200_OK, content=jsonable_encoder(body))

    return application


app = create_app()

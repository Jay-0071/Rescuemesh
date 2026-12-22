from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.allocations import LoginRequest, LoginResponse, UserRead
from app.services.audit_service import record_audit_log
from app.services.auth import create_access_token, ensure_dev_operator, verify_password
from app.services.rate_limit import check_rate_limit

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    """Authenticate an operator/responder and issue a bearer token."""
    if settings.rate_limit_enabled:
        client_ip = request.client.host if request.client else "unknown"
        allowed, retry_after, _ = check_rate_limit(
            "login", client_ip, settings.rate_limit_login_per_minute
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts; please wait before retrying.",
                headers={"Retry-After": str(retry_after)},
            )

    username = payload.username.strip()
    user = db.scalar(select(User).where(User.username == username))
    if user is None and username == settings.dev_operator_username.strip():
        user = ensure_dev_operator(db, settings)

    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    token = create_access_token(user, settings)
    record_audit_log(
        db,
        actor=user,
        action="operator_login",
        entity_type="user",
        entity_id=str(user.id),
        details={"role": user.role},
    )
    db.commit()
    return LoginResponse(access_token=token, user=UserRead.model_validate(user))


@router.get("/me", response_model=UserRead)
def read_me(current_user: User = Depends(get_current_user)) -> User:
    """Return the currently authenticated operator profile."""
    return current_user

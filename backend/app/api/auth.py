import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import User, UserProfile
from app.schemas.schemas import (
    FirebaseAuthRequest,
    TokenResponse,
    UserLogin,
    UserOut,
    UserRegister,
)
from app.utils.firebase_auth import verify_firebase_id_token
from app.utils.security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserRegister, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=normalized_email,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    profile = UserProfile(user_id=user.id, career_interests=[])
    db.add(profile)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login_user(payload: UserLogin, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/token", response_model=TokenResponse)
def login_oauth2_form(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    """OAuth2 password flow endpoint for interactive OpenAPI (/docs) authentication."""
    normalized_email = form_data.username.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/firebase", response_model=TokenResponse)
def firebase_google_login(payload: FirebaseAuthRequest, db: Session = Depends(get_db)):
    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    uid = (decoded.get("uid") or decoded.get("sub") or "").strip()
    normalized_email = (decoded.get("email") or "").strip().lower()
    display_name = (
        decoded.get("name") or payload.full_name or normalized_email.split("@")[0]
    ).strip()[:150]
    photo_url = (decoded.get("picture") or payload.photo_url or "").strip()[:500]

    user = db.query(User).filter(User.firebase_uid == uid).first()
    if not user:
        user = db.query(User).filter(User.email == normalized_email).first()

    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User account is inactive.",
            )
        changed = False
        if user.firebase_uid != uid:
            user.firebase_uid = uid
            changed = True
        if display_name and user.full_name != display_name:
            user.full_name = display_name
            changed = True
        if photo_url and user.photo_url != photo_url:
            user.photo_url = photo_url
            changed = True
        if not user.auth_provider:
            user.auth_provider = "google"
            changed = True
        if changed:
            db.commit()
            db.refresh(user)
    else:
        user = User(
            full_name=display_name or "Career Explorer",
            email=normalized_email,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            firebase_uid=uid,
            auth_provider="google",
            photo_url=photo_url,
        )
        db.add(user)
        db.flush()
        db.add(UserProfile(user_id=user.id, career_interests=[]))
        db.commit()
        db.refresh(user)

    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)

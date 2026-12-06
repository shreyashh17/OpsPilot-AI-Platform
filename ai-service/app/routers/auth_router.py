from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import USER_DIRECTORY, authenticate_user, create_access_token, get_current_user
from app.schemas import LoginRequest, LoginResponse, UserOut


router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=LoginResponse)
async def login(payload: LoginRequest) -> LoginResponse:
    user = authenticate_user(payload.email, payload.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(user)
    return LoginResponse(access_token=token, user=user)


@router.get("/me", response_model=UserOut)
async def get_me(user: UserOut = Depends(get_current_user)) -> UserOut:
    return user


@router.get("/demo-accounts")
async def list_demo_accounts():
    """Return non-sensitive directory of demo accounts for quick login UI selection."""
    return [
        {
            "user_id": v["user_id"],
            "name": v["name"],
            "email": v["email"],
            "role": v["role"],
            "department": v["department"],
        }
        for v in USER_DIRECTORY.values()
    ]

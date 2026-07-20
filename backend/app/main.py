from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie
from contextlib import asynccontextmanager

from app.config import settings

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize Beanie database connection on startup
    print("Initializing Beanie with MongoDB URL:", settings.MONGODB_URL)
    
    # Import models here to avoid circular imports
    from app.models import User, Journey, Expense
    
    client = AsyncIOMotorClient(settings.MONGODB_URL)
    # Monkey-patch append_metadata to prevent TypeError with Motor 3.x
    client.append_metadata = lambda *args, **kwargs: None
    
    # Extract DB name from the connection string or default to 'traveltrack'
    db_name = settings.MONGODB_URL.split("/")[-1].split("?")[0] or "traveltrack"
    
    await init_beanie(
        database=client[db_name],
        document_models=[User, Journey, Expense]
    )
    print("Database connection initialized successfully!")
    yield
    print("Shutting down database connections...")

app = FastAPI(
    title=settings.PROJECT_NAME,
    lifespan=lifespan
)

# Exception handlers to enforce standard JSON response shapes
@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    if isinstance(exc.detail, dict) and "code" in exc.detail:
        error_detail = exc.detail
    else:
        error_detail = {
            "code": "API_ERROR",
            "message": str(exc.detail)
        }
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "data": None,
            "error": error_detail
        }
    )

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "data": None,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Input validation failed.",
                "details": exc.errors()
            }
        }
    )

# Setup CORS middleware
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from app.routers.auth import router as auth_router
from app.routers.journeys import router as journeys_router
from app.routers.expenses import router as expenses_router

app.include_router(auth_router)
app.include_router(journeys_router)
app.include_router(expenses_router)

@app.get("/api/ping")
async def ping():
    return {"status": "ok"}


from pydantic import BaseModel


class DatabaseHealthResponse(BaseModel):
    configured: bool
    connected: bool
    status: str

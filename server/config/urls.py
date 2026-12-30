from django.urls import path
from monitoring import api

urlpatterns = [
    path("api/session/", api.session),
    path("api/board/", api.board),
    path("api/change/", api.change),
    path("api/status/", api.status),
]

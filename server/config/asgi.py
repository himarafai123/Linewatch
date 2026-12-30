from channels.auth import AuthMiddlewareStack
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import AllowedHostsOriginValidator
from django.core.asgi import get_asgi_application
from django.urls import path

app = get_asgi_application()


class Updates(AsyncWebsocketConsumer):
    async def connect(self):
        if not self.scope["user"].is_authenticated:
            await self.close()
            return
        await self.channel_layer.group_add("dashboard", self.channel_name)
        await self.accept()

    async def invalidate(self, event):
        # No account or monitor data travels over the socket.
        await self.send(text_data="refresh")

    async def disconnect(self, code):
        await self.channel_layer.group_discard("dashboard", self.channel_name)


application = ProtocolTypeRouter(
    {
        "http": app,
        "websocket": AllowedHostsOriginValidator(
            AuthMiddlewareStack(URLRouter([path("ws/", Updates.as_asgi())]))
        ),
    }
)

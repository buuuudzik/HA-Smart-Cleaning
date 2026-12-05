"""Expose the read-only Smart Cleaning dashboard to Home Assistant."""

import asyncio

import aiohttp

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP


def restricted_view(view, user):
    vacuum = view.get("vacuum")
    if not user.is_admin and (
        view.get("widgetsAdminOnly")
        or not vacuum
        or not user.permissions.check_entity(vacuum, POLICY_READ)
    ):
        return {"accessDenied": True}
    return {key: view[key] for key in ("connected", "robot", "timeZone", "rooms", "active")}


async def async_setup(hass, config):
    """Register a read-only command using the add-on's private socket."""
    connector = aiohttp.UnixConnector(
        path=hass.config.path(".smart_cleaning", "cards.sock")
    )
    session = aiohttp.ClientSession(
        connector=connector, timeout=aiohttp.ClientTimeout(total=10)
    )

    @websocket_api.websocket_command({"type": "smart_cleaning/status"})
    @websocket_api.async_response
    async def status(hass, connection, msg):
        try:
            async with session.get("http://localhost/status") as response:
                response.raise_for_status()
                view = await response.json()
        except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError):
            connection.send_error(msg["id"], "unavailable", "Smart Cleaning is unavailable.")
            return
        connection.send_result(msg["id"], restricted_view(view, connection.user))

    async def close_session(_event):
        await session.close()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, close_session)
    websocket_api.async_register_command(hass, status)
    return True

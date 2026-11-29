from __future__ import annotations

import ipaddress
import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

_HOSTNAME = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$")


def _valid_destination_host(value: str) -> bool:
    if value.lower() in {"localhost", "127.0.0.1", "::1"}:
        return True
    try:
        ipaddress.ip_address(value)
        return True
    except ValueError:
        pass
    return len(value) <= 253 and bool(_HOSTNAME.fullmatch(value))


class TransferOptions(BaseModel):
    protocol: Literal["zenlink", "tcp"] = "zenlink"
    chunk_size: int = Field(default=65536, ge=1024, le=1_048_576)
    mtu: int = Field(default=1200, ge=256, le=9000)
    flow_window: int = Field(default=4 * 1024 * 1024, ge=4096, le=0xFFFFFFFF)
    timeout_ms: int = Field(default=30000, ge=100, le=600000)
    stats_interval_ms: int = Field(default=250, ge=0, le=60000)
    overwrite: bool = False
    trace: bool = True
    destination_host: str = Field(default="127.0.0.1", max_length=253)
    destination_port: int | None = Field(default=None, ge=1, le=65535)
    managed_receiver: bool = True

    @field_validator("destination_host")
    @classmethod
    def destination_host_is_valid(cls, value: str) -> str:
        host = value.strip()
        if not _valid_destination_host(host):
            raise ValueError("destination host must be an IP address or hostname")
        return host

    @model_validator(mode="after")
    def options_are_consistent(self) -> TransferOptions:
        payload_per_segment = self.mtu - 40 - 8  # header plus metadata prefix budget
        if self.chunk_size > payload_per_segment * 64:
            raise ValueError("chunk size requires too many segments for this MTU")
        if self.managed_receiver:
            if self.destination_host.lower() not in {"localhost", "127.0.0.1", "::1"}:
                raise ValueError("a managed receiver can only be used with a loopback destination")
        elif self.destination_port is None:
            raise ValueError("destination port is required when sending to another receiver")
        return self


class ReceiverOptions(BaseModel):
    port: int = Field(default=19000, ge=1024, le=65535)
    protocol: Literal["zenlink"] = "zenlink"
    flow_window: int = Field(default=4 * 1024 * 1024, ge=4096, le=0xFFFFFFFF)
    idle_timeout_ms: int = Field(default=30000, ge=1000, le=600000)
    stats_interval_ms: int = Field(default=250, ge=0, le=60000)
    trace: bool = True
    overwrite: bool = False


class TransferSummary(BaseModel):
    id: str
    status: str
    protocol: str
    filename: str
    file_size: int
    created_at: datetime
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str = ""
    event_count: int = 0
    direction: str = "send"
    destination_host: str = "127.0.0.1"
    destination_port: int | None = None
    managed_receiver: bool = True
    progress_percent: float = 0
    bytes_transferred: int = 0
    throughput_mbps: float = 0
    verification: str = "pending"
    result: dict[str, Any] | None = None


class ReceiverSummary(BaseModel):
    id: str
    status: str
    protocol: str
    requested_port: int
    bound_port: int | None = None
    output_dir: str
    filename: str | None = None
    file_size: int = 0
    progress_percent: float = 0
    bytes_transferred: int = 0
    engine_verified: bool | None = None
    created_at: datetime
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str = ""
    event_count: int = 0
    result: dict[str, Any] | None = None


class BenchmarkOptions(BaseModel):
    size_bytes: int = Field(default=50 * 1024 * 1024, ge=1024)
    runs: int = Field(default=3, ge=1, le=20)
    chunk_size_bytes: int = Field(default=65536, ge=1024)
    mtu_bytes: int = Field(default=1200, ge=256, le=9000)
    seed: int = Field(default=20261129, ge=0)
    timeout_seconds: int = Field(default=120, ge=1, le=3600)
    scenarios: str = Field(default="loopback,loss1,delay20,mixed")
    protocols: str = Field(default="zenlink,tcp")


class JobSummary(BaseModel):
    id: str
    status: str
    kind: str
    created_at: datetime
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str = ""
    event_count: int = 0
    result: dict[str, Any] | None = None

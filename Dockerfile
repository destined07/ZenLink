FROM python:3.12-slim

# OS packages needed by the C++ engine and the Vite frontend build.
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential \
      cmake \
      libsodium-dev \
      nodejs \
      npm \
      git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

COPY . .

RUN pip install --no-cache-dir -r api/requirements.txt
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DZENLINK_BUILD_TESTS=OFF \
    && cmake --build build -j2
RUN cd web && npm ci && npm run build

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["python", "scripts/run_api.py"]

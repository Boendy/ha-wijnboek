FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN pip install "PyJWT[crypto]>=2.8,<3" "websockets>=13,<16" tzdata
COPY app /app
WORKDIR /app
CMD ["python3", "/app/server.py"]

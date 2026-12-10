FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN pip install "anthropic==2.19.0" "PyJWT[crypto]>=2.8,<3"
COPY app /app
WORKDIR /app
CMD ["python3", "/app/server.py"]

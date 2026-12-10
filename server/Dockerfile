FROM python:3.12-slim
WORKDIR /app
COPY navigator.py .
ENV PYTHONUNBUFFERED=1
USER nobody
CMD ["python", "navigator.py"]

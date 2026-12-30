FROM docker:28-cli AS cli
FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends openssh-server ca-certificates \
 && rm -rf /var/lib/apt/lists/* /etc/ssh/ssh_host_* \
 && useradd -M -u 1000 -s /bin/sh -d /data -p '*' player \
 && mkdir -p /new /data /backup /jail/data /run/sysactyl \
 && chown 1000:1000 /new /data /backup /jail/data
COPY --from=cli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /opt/sysactyl
COPY native/*.py native/catalog.json ./
ENV PYTHONDONTWRITEBYTECODE=1 HOME=/tmp
ENTRYPOINT ["python3","/opt/sysactyl/agent.py"]

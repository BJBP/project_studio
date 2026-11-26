# SSH tunnel that lends this computer's Whisper to an edge. See tunnel.sh.
FROM alpine:3.20
RUN apk add --no-cache openssh-client jq
COPY tunnel.sh /tunnel.sh
ENTRYPOINT ["sh", "/tunnel.sh"]

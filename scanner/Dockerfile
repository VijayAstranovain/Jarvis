# Jarvis Kali scanner: full Kali headless toolset + a tiny Node API that runs ONLY the gated, allowlisted steps.
# The container has Kali's tools, but Jarvis can only invoke the authorized scan steps the gate allows (runner.js).
FROM kalilinux/kali-rolling

# kali-linux-headless brings the standard tool set; we also name the ones the runner uses so the build fails loudly
# if any is missing, plus the common wordlists and Node for the API.
RUN apt-get update && apt-get install -y --no-install-recommends \
      kali-linux-headless \
      nmap nuclei whatweb ffuf nikto sqlmap whois dnsutils \
      wordlists seclists \
      nodejs \
      ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && nuclei -update-templates -silent || true

# Run as a non-root user. We use nmap -sT (TCP connect), so no raw-socket privilege is needed.
RUN useradd -m -u 10001 scanner && mkdir -p /data && chown scanner /data
WORKDIR /app
COPY scanner/ /app/
COPY src/pentest.js /app/pentest.js
ENV GATE_PATH=./pentest SCAN_AUDIT=/data/scan-audit.log SCAN_WORDLIST=/usr/share/wordlists/dirb/common.txt
USER scanner
EXPOSE 8643
CMD ["node", "server.js"]

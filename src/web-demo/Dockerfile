# syntax=docker/dockerfile:1
# The web demo (desktop-demo.hagicode.com) on a container host: the same build CircleCI publishes, served by nginx.
# The build context is the repository root. The default npm registry is the public one; on the LAN,
# pass NPM_REGISTRY as a build variable.
FROM node:24-bookworm AS build

ARG NPM_REGISTRY=https://registry.npmjs.org/
ENV npm_config_registry=${NPM_REGISTRY}
# pnpm 12 reads the registry from ~/.npmrc, not from npm_config_registry.
RUN printf 'registry=%s\n' "${NPM_REGISTRY}" > /root/.npmrc
ARG PNPM_VERSION=12.16.1
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

COPY . .
RUN pnpm install --offline --frozen-lockfile

# The release version the demo shows. It comes from the git tags, which a shallow clone lacks;
# empty falls back to package.json.
ARG WEB_DEMO_VERSION=
RUN pnpm run build:demo

FROM nginx:alpine
COPY --from=build /app/dist-web-demo /usr/share/nginx/html
# Relative directory redirects: behind the HTTPS proxy an absolute Location points at the wrong host.
RUN printf 'absolute_redirect off;\n' > /etc/nginx/conf.d/00-relative-redirect.conf && nginx -t
EXPOSE 80

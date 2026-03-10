export function buildManagedUpstreamUrl(baseUrl: string, path: string): string {
  const url = new URL(baseUrl);
  const normalizedPath = path.replace(/^\/+/, "");
  const normalizedBasePath = url.pathname.replace(/\/+$/, "");

  if (!normalizedBasePath || normalizedBasePath === "/") {
    url.pathname = `/v1/${normalizedPath}`;
    return url.toString();
  }

  if (normalizedBasePath.endsWith(`/${normalizedPath}`)) {
    url.pathname = normalizedBasePath;
    return url.toString();
  }

  if (normalizedBasePath.endsWith("/v1")) {
    url.pathname = `${normalizedBasePath}/${normalizedPath}`;
    return url.toString();
  }

  url.pathname = `${normalizedBasePath}/v1/${normalizedPath}`;
  return url.toString();
}

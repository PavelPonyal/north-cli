const decoder = new TextDecoder();

export interface SseEvent {
  event?: string;
  data: string;
}

export async function* parseSseStream(response: Response): AsyncGenerator<SseEvent, void, void> {
  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  let buffer = "";

  while (true) {
    const result = await reader.read();
    if (result.done) {
      break;
    }

    buffer += decoder.decode(result.value, { stream: true });

    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex >= 0) {
      const chunk = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      const event = parseSseChunk(chunk);
      if (event) {
        yield event;
      }
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  buffer += decoder.decode();
  const tail = parseSseChunk(buffer);
  if (tail) {
    yield tail;
  }
}

function parseSseChunk(chunk: string): SseEvent | undefined {
  const trimmed = chunk.trim();
  if (!trimmed) {
    return undefined;
  }

  const lines = trimmed.split(/\r?\n/);
  let event: string | undefined;
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
      continue;
    }

    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }

  return event
    ? {
        event,
        data: dataLines.join("\n"),
      }
    : {
        data: dataLines.join("\n"),
      };
}

export function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

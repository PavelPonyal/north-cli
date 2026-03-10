import { APP_NAME } from "./constants.js";

export interface SecretStore {
  getSecret(account: string, key: string): Promise<string | null>;
  setSecret(account: string, key: string, value: string): Promise<void>;
  deleteSecret(account: string, key: string): Promise<void>;
}

export class KeychainSecretStore implements SecretStore {
  public async getSecret(account: string, key: string): Promise<string | null> {
    const keytar = await loadKeytar();
    return keytar.getPassword(this.serviceName(account), key);
  }

  public async setSecret(account: string, key: string, value: string): Promise<void> {
    const keytar = await loadKeytar();
    await keytar.setPassword(this.serviceName(account), key, value);
  }

  public async deleteSecret(account: string, key: string): Promise<void> {
    const keytar = await loadKeytar();
    await keytar.deletePassword(this.serviceName(account), key);
  }

  private serviceName(account: string): string {
    return `${APP_NAME}:${account}`;
  }
}

export class MemorySecretStore implements SecretStore {
  private readonly store = new Map<string, string>();

  public async getSecret(account: string, key: string): Promise<string | null> {
    return this.store.get(`${account}:${key}`) ?? null;
  }

  public async setSecret(account: string, key: string, value: string): Promise<void> {
    this.store.set(`${account}:${key}`, value);
  }

  public async deleteSecret(account: string, key: string): Promise<void> {
    this.store.delete(`${account}:${key}`);
  }
}

async function loadKeytar(): Promise<{
  getPassword(service: string, key: string): Promise<string | null>;
  setPassword(service: string, key: string, value: string): Promise<void>;
  deletePassword(service: string, key: string): Promise<boolean>;
}> {
  const imported = (await import("keytar")) as {
    default?: {
      getPassword(service: string, key: string): Promise<string | null>;
      setPassword(service: string, key: string, value: string): Promise<void>;
      deletePassword(service: string, key: string): Promise<boolean>;
    };
    getPassword(service: string, key: string): Promise<string | null>;
    setPassword(service: string, key: string, value: string): Promise<void>;
    deletePassword(service: string, key: string): Promise<boolean>;
  };

  return imported.default ?? imported;
}

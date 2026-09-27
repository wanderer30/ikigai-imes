declare module "bonjour-service" {
  export class Bonjour {
    constructor(opts?: { interface?: string });
    publish(options: {
      name: string;
      type: string;
      port: number;
      protocol?: string;
      host?: string;
      disableIPv6?: boolean;
      txt?: Record<string, string>;
    }): { stop: () => void };
    destroy(): void;
  }

  export default Bonjour;
}

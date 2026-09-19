declare module "bonjour-service" {
  export class Bonjour {
    publish(options: {
      name: string;
      type: string;
      port: number;
      protocol?: string;
      txt?: Record<string, string>;
    }): { stop: () => void };
    destroy(): void;
  }

  export default Bonjour;
}

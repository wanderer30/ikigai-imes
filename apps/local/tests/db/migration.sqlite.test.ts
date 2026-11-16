import "./disposable-db";
import { defineMigrationSuite } from "./migration.suite";

defineMigrationSuite("sqlite");

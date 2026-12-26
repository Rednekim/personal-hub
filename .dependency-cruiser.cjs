/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies cause initialization bugs and break module boundaries.",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "no-cross-feature-imports",
      severity: "error",
      comment: "Sibling features must not import from each other directly.",
      from: {
        path: "^src/features/([^/]+)/",
      },
      to: {
        path: "^src/features/(?!$1/).+",
      },
    },
    {
      name: "no-ui-importing-db",
      severity: "error",
      comment: "UI layers must never import from src/server/db/.",
      from: {
        path: "^src/(components/|features/[^/]+/components/|app/.+/(page|layout|loading|error|not-found)\\.tsx$|app/(page|layout|loading|error|not-found|global-error)\\.tsx$)",
      },
      to: {
        path: "^src/server/db/",
      },
    },
    {
      name: "no-shared-importing-features",
      severity: "error",
      comment:
        "Shared lib, UI primitives, and server foundations cannot import from features or app.",
      from: {
        path: "^src/(lib|components|server)/",
      },
      to: {
        path: "^src/(features|app)/",
      },
    },
    {
      name: "no-client-importing-server",
      severity: "error",
      comment: "Feature UI components and client helpers cannot import server-only modules.",
      from: {
        path: "^src/features/[^/]+/(components|lib)/",
      },
      to: {
        path: "^src/server/",
      },
    },
    {
      name: "no-ui-importing-feature-service",
      severity: "error",
      comment:
        "Feature UI components must not import feature service modules or server parsers; place shared types in types.ts and pure helpers in src/lib/.",
      from: {
        path: "^src/features/[^/]+/components/",
      },
      to: {
        path: "^src/features/[^/]+/(service\\.ts|lib/(pdf-text-extract|pdf-parser|csv-parser)\\.ts)$",
        dependencyTypesNot: ["type-only"],
      },
    },
  ],
  options: {
    exclude: {
      path: "^android-twa/",
    },
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
  },
};

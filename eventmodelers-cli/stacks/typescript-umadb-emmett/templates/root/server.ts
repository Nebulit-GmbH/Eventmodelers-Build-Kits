import {join} from 'path';
import {pathToFileURL} from 'url';
import {getApplication, startAPI, WebApiSetup} from '@event-driven-io/emmett-expressjs';
import {glob} from "glob";
import express, {Application, Request, Response} from 'express';
import {jsonBigIntReplacer} from './src/util/sanitize';
import {closeEventstore, findEventstore} from "./src/common/loadEventstore";
import {startProjections, stopProjections} from "./src/common/projections";
import {closeDb} from "./src/common/db";
import swaggerUi from 'swagger-ui-express'
import {specs} from './src/swagger';
import cors from 'cors';
import type {UmaDbEventStore} from "@umadb/emmett";

async function startServer() {

    const eventStore = await findEventstore()
    // Slices run straight from TypeScript source (tsx) — there is no dist/ build.
    const slicesBase = join(import.meta.dirname, 'src/slices');
    const routesPattern = join(slicesBase, '**/routes{,-*}.ts');

    const routeFiles = await glob(routesPattern, {nodir: true, windowsPathsNoEscape: true});
    console.log('Found route files:', routeFiles);

    const processorPattern = join(slicesBase, '**/processor{,-*}.ts');
    const processorFiles = await glob(processorPattern, {nodir: true, windowsPathsNoEscape: true});
    console.log('Found processor files:', processorFiles);

    const commonPattern = join(import.meta.dirname, 'src/common/routes{,-*}.ts');
    const commonRouteFiles = await glob(commonPattern, {nodir: true, windowsPathsNoEscape: true});
    console.log('Found common route files:', commonRouteFiles);


    await startProjections(eventStore);

    const rootApp: Application = express();
    rootApp.set('json replacer', jsonBigIntReplacer);

    const corsOrigins = process.env.CORS_ORIGINS?.split(',').map(o => o.trim()) ?? ['http://localhost:3000', 'http://localhost:3001'];
    rootApp.use(cors({
        origin: corsOrigins,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Content-Encoding',  'accept-encoding', 'Authorization','x-user-id','x-causation-id','x-correlation-id']
    }));

    const webApis: WebApiSetup[] = [];

    for (const file of routeFiles.concat(commonRouteFiles)) {
        const webApiModule: { api: () => WebApiSetup } = await import(pathToFileURL(file).href);
        if (typeof webApiModule.api == 'function') {
            webApis.push(webApiModule.api());
        } else {
            console.error(`Expected api function to be defined in ${file}`);
        }
    }

    const startedProcessors: Array<{ stop: () => Promise<void> }> = [];

    for (const processorFile of processorFiles) {
        const processor: { processor: { start: (eventStore: UmaDbEventStore) => Promise<void>; stop: () => Promise<void> } } = await import(pathToFileURL(processorFile).href);
        if (typeof processor.processor.start == "function") {
            console.log(`starting processor ${processorFile}`)
            processor.processor.start(eventStore).catch(err => console.error(`Processor ${processorFile} failed:`, err));
            startedProcessors.push(processor.processor);
        }
    }

    const shutdown = async (signal: string) => {
        console.log(`${signal} received, shutting down processors...`);
        await Promise.allSettled(startedProcessors.map(p => p.stop()));
        await stopProjections();
        await closeEventstore();
        await closeDb();
        console.log('shutdown complete');
        process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    // Get the main application from emmett
    const childApp: Application = getApplication({
        apis: webApis,
        disableJsonMiddleware: false,
        enableDefaultExpressEtag: true,
    });
    childApp.set('json replacer', jsonBigIntReplacer);

    // Swagger UI endpoints
    childApp.use('/api-docs', swaggerUi.serve);
    childApp.get('/api-docs', swaggerUi.setup(specs, {
        swaggerOptions: {
            urls: [
                {
                    url: '/swagger.json',
                    name: 'JSON',
                },
            ],
        },
    }));

    // OpenAPI spec endpoint
    childApp.get('/swagger.json', (req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/json');
        res.send(specs);
    });

    const port = parseInt(process.env.PORT || '3000', 10);
    console.log(`> Ready on port ${port}`);

    rootApp.use((req: Request, _res: Response, next) => {
        console.log(`[${req.method}] ${req.path}`);
        next();
    });

    rootApp.use(express.json());


    rootApp.use(childApp)
    // Start the main application
    startAPI(rootApp, {port: port});

    process.on('unhandledRejection', (reason, promise) => {
        console.error('⛔ Unhandled Rejection:', reason);
        if (reason instanceof Error && reason.stack) {
            console.error('Stack trace:\n', reason.stack);
        }
    });
}

startServer().catch(error => {
    console.error('Failed to start server:', error);
    process.exit(1);
});
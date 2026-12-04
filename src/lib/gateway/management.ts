import { prisma } from '../db';
import { routeConfigSchema, type RouteConfig } from './config';
import { upstreamUrl } from './destination';

export async function saveOwnedGatewayRoute(userId: string, projectId: string, input: RouteConfig) {
  const config = routeConfigSchema.parse(input);
  const { name, method, requiredScopes, ...settings } = config;
  const where = { id: projectId, userId };
  const { slug } = await prisma.project.findUniqueOrThrow({ where, select: { slug: true } });
  const update = {
    ...settings,
    upstreamUrl: upstreamUrl(settings.upstreamUrl, slug).href,
    requiredScopes: JSON.stringify(requiredScopes),
  };

  await prisma.project.update({
    where,
    data: {
      gatewayRoutes: { upsert: {
        where: { projectId_name_method: { projectId, name, method } },
        create: { name, method, ...update },
        update,
      } },
    },
    select: { id: true },
  });
}

export async function deleteOwnedGatewayRoute(userId: string, id: string) {
  const { count } = await prisma.gatewayRoute.deleteMany({ where: { id, project: { userId } } });
  return count === 1;
}

import { createServerFn } from "@tanstack/react-start";
import type { GranularPermissions } from "@/types/database";
import { validateInput } from "@/lib/validation";
import {
  createAppSchema,
  updateAppSchema,
  getAppSchema,
  deleteAppSchema,
  pinAppSchema,
  updateAppOrderSchema,
  bulkDeleteAppsSchema,
  bulkUpdateCategorySchema,
  bulkToggleHealthCheckSchema,
  bulkExportAppsSchema,
  bulkUpdateTagsSchema,
  refreshAppIconsSchema,
  reorderAppsItemSchema,
} from "@/lib/validation/schemas/app";

// Fields that affect health check behavior and should trigger cache invalidation
const HEALTH_CHECK_FIELDS = [
  "healthCheckEnabled",
  "healthCheckType",
  "healthCheckUrl",
  "healthCheckTTL",
  "localUrl",
  "remoteUrl",
  "uptimeKumaMonitorId",
] as const;

export const getApps = createServerFn({ method: "GET" }).handler(async () => {
  const { getDb } = await import("./get-db");
  const { eq, and, asc, inArray, isNotNull } = await import("drizzle-orm");
  const { getOptionalSession } = await import("./auth-utils.server");
  const { apps, appShares } = await import("@/database/schema");

  const db = await getDb();

  const session = await getOptionalSession();
  if (!session) return { apps: [], sharedApps: [] };

  // Get user's own apps
  const userApps = await db.query.apps.findMany({
    where: eq(apps.userId, session.user.id),
    orderBy: [asc(apps.sortOrder), asc(apps.name)],
    with: {
      category: true,
      tags: {
        with: {
          tag: true,
        },
      },
    },
  });

  // Get apps shared with this user
  const shares = await db.query.appShares.findMany({
    where: and(
      eq(appShares.sharedWithId, session.user.id),
      isNotNull(appShares.appId)
    ),
    with: {
      app: {
        with: {
          category: true,
          tags: {
            with: {
              tag: true,
            },
          },
        },
      },
      owner: true,
    },
  });

  // Get apps shared via category
  const categoryShares = await db.query.appShares.findMany({
    where: and(
      eq(appShares.sharedWithId, session.user.id),
      isNotNull(appShares.categoryId)
    ),
  });

  // Get apps from shared categories
  let categorySharedApps: typeof userApps = [];
  if (categoryShares.length > 0) {
    const sharedCategoryIds = categoryShares.map(s => s.categoryId).filter(Boolean) as string[];
    categorySharedApps = await db.query.apps.findMany({
      where: inArray(apps.categoryId, sharedCategoryIds),
      orderBy: [asc(apps.sortOrder), asc(apps.name)],
      with: {
        category: true,
        tags: {
          with: {
            tag: true,
          },
        },
      },
    });
  }

  // Create a map of category shares for permission lookup
  const categoryShareMap = new Map(
    categoryShares.map(s => [s.categoryId, s])
  );

  return {
    apps: userApps.map((app) => ({
      ...app,
      tags: app.tags.map((t) => t.tag),
      isOwner: true,
      permissions: {
        canView: true,
        canEdit: true,
        canSeeHealth: true,
        canAccessRemoteUrl: true,
        canAccessLocalUrl: true,
        canDelete: true,
      } as GranularPermissions,
    })),
    sharedApps: [
      // Direct app shares
      ...shares
        .filter(s => s.app)
        .map((share) => ({
          ...share.app!,
          tags: share.app!.tags.map((t) => t.tag),
          isOwner: false,
          sharedBy: {
            id: share.owner.id,
            name: share.owner.name,
            email: share.owner.email,
            image: share.owner.image,
          },
          shareId: share.id,
          permissions: {
            canView: share.canView,
            canEdit: share.canEdit,
            canSeeHealth: share.canSeeHealth,
            canAccessRemoteUrl: share.canAccessRemoteUrl,
            canAccessLocalUrl: share.canAccessLocalUrl,
            canDelete: share.canDelete,
          } as GranularPermissions,
        })),
      // Category-based shares
      ...categorySharedApps.map((app) => {
        const categoryShare = categoryShareMap.get(app.categoryId);
        return {
          ...app,
          tags: app.tags.map((t) => t.tag),
          isOwner: false,
          sharedViaCategory: true,
          shareId: categoryShare?.id,
          permissions: categoryShare ? {
            canView: categoryShare.canView,
            canEdit: categoryShare.canEdit,
            canSeeHealth: categoryShare.canSeeHealth,
            canAccessRemoteUrl: categoryShare.canAccessRemoteUrl,
            canAccessLocalUrl: categoryShare.canAccessLocalUrl,
            canDelete: categoryShare.canDelete,
          } as GranularPermissions : {
            canView: true,
            canEdit: false,
            canSeeHealth: false,
            canAccessRemoteUrl: false,
            canAccessLocalUrl: false,
            canDelete: false,
          } as GranularPermissions,
        };
      }),
    ],
  };
});

export const getApp = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { id } = validateInput(getAppSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    const app = await db.query.apps.findFirst({
      where: and(eq(apps.id, id), eq(apps.userId, session.user.id)),
      with: {
        category: true,
        tags: {
          with: {
            tag: true,
          },
        },
      },
    });

    if (!app) throw new Error("App not found");

    return {
      ...app,
      tags: app.tags.map((t) => t.tag),
    };
  }
);

export const createApp = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input using schema
    const validData = validateInput(createAppSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps, appTags } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    const { tagIds, ...appData } = validData;

    return db.transaction(async (tx) => {
      const [newApp] = await tx
        .insert(apps)
        .values({
          ...appData,
          userId: session.user.id,
        })
        .returning();

      if (tagIds?.length) {
        await tx.insert(appTags).values(
          tagIds.map((tagId) => ({
            appId: newApp.id,
            tagId,
          }))
        );
      }

      return newApp;
    });
  }
);

export const updateApp = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input using schema
    const validData = validateInput(updateAppSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { invalidateAppCache } = await import("./health-cache.server");
    const { apps, appTags } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    const { id, tagIds, ...updateData } = validData;

    // Check if any health check related fields are being updated
    const shouldInvalidateCache = HEALTH_CHECK_FIELDS.some(
      (field) => field in updateData
    );

    const updatedApp = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(apps)
        .set({ ...updateData, updatedAt: new Date() })
        .where(and(eq(apps.id, id), eq(apps.userId, session.user.id)))
        .returning();

      if (!row) throw new Error("App not found");

      if (tagIds !== undefined) {
        await tx.delete(appTags).where(eq(appTags.appId, id));
        if (tagIds.length) {
          await tx.insert(appTags).values(
            tagIds.map((tagId) => ({
              appId: id,
              tagId,
            }))
          );
        }
      }

      return row;
    });

    // Invalidate health cache if health check settings changed
    if (shouldInvalidateCache) {
      await invalidateAppCache(id, session.user.id);
    }

    return updatedApp;
  }
);

export const deleteApp = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { id } = validateInput(deleteAppSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    await db.delete(apps).where(and(eq(apps.id, id), eq(apps.userId, session.user.id)));

    return { success: true };
  }
);

export const reorderApps = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    const validData = validateInput(reorderAppsItemSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    if (!validData.length) return { success: true };

    // Batch update using a transaction for better performance
    await db.transaction(async (tx) => {
      await Promise.all(
        validData.map(({ id, sortOrder }) =>
          tx
            .update(apps)
            .set({ sortOrder })
            .where(and(eq(apps.id, id), eq(apps.userId, session.user.id)))
        )
      );
    });

    return { success: true };
  }
);

export const pinApp = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { id, pinned } = validateInput(pinAppSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    const [updatedApp] = await db
      .update(apps)
      .set({ pinned, updatedAt: new Date() })
      .where(and(eq(apps.id, id), eq(apps.userId, session.user.id)))
      .returning();

    if (!updatedApp) throw new Error("App not found");

    return updatedApp;
  }
);

export const getPinnedApps = createServerFn({ method: "GET" }).handler(async () => {
  const { getDb } = await import("./get-db");
  const { eq, and, asc } = await import("drizzle-orm");
  const { getOptionalSession } = await import("./auth-utils.server");
  const { apps } = await import("@/database/schema");

  const db = await getDb();

  const session = await getOptionalSession();
  if (!session) return { apps: [] };

  const pinnedApps = await db.query.apps.findMany({
    where: and(eq(apps.userId, session.user.id), eq(apps.pinned, true)),
    orderBy: [asc(apps.sortOrder), asc(apps.name)],
    with: {
      category: true,
    },
  });

  return { apps: pinnedApps };
});

// Bulk delete apps
export const bulkDeleteApps = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids } = validateInput(bulkDeleteAppsSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps, appTags } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    // First delete app tags
    await db.delete(appTags).where(inArray(appTags.appId, ids));

    // Then delete apps (only those belonging to this user)
    await db
      .delete(apps)
      .where(and(inArray(apps.id, ids), eq(apps.userId, session.user.id)));

    return { deleted: ids.length };
  }
);

// Bulk update category
export const bulkUpdateCategory = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids, categoryId } = validateInput(bulkUpdateCategorySchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    await db
      .update(apps)
      .set({ categoryId, updatedAt: new Date() })
      .where(and(inArray(apps.id, ids), eq(apps.userId, session.user.id)));

    return { updated: ids.length };
  }
);

// Bulk toggle health check
export const bulkToggleHealthCheck = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids, enabled } = validateInput(bulkToggleHealthCheckSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { invalidateMultipleAppCaches } = await import("./health-cache.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    await db
      .update(apps)
      .set({ healthCheckEnabled: enabled, updatedAt: new Date() })
      .where(and(inArray(apps.id, ids), eq(apps.userId, session.user.id)));

    // Invalidate health cache for all affected apps
    await invalidateMultipleAppCaches(ids, session.user.id);

    return { updated: ids.length };
  }
);

// Refresh icons for apps (detect icons based on name)
export const refreshAppIcons = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids } = validateInput(refreshAppIconsSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { getIconUrl } = await import("./icons.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    // Get the apps to refresh
    const appsToRefresh = await db.query.apps.findMany({
      where: and(inArray(apps.id, ids), eq(apps.userId, session.user.id)),
    });

    const updatedIcons: { id: string; name: string; icon: string | null }[] = [];

    for (const app of appsToRefresh) {
      const iconUrl = getIconUrl(app.name);
      if (iconUrl) {
        await db
          .update(apps)
          .set({ icon: iconUrl, updatedAt: new Date() })
          .where(eq(apps.id, app.id));
        updatedIcons.push({ id: app.id, name: app.name, icon: iconUrl });
      }
    }

    return { updated: updatedIcons.length, icons: updatedIcons };
  }
);

// Update app sort order (for drag and drop reordering)
export const updateAppOrder = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { orderedIds } = validateInput(updateAppOrderSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    if (!orderedIds.length) return { updated: 0 };

    const now = new Date();

    // Batch update using a transaction for better performance
    await db.transaction(async (tx) => {
      await Promise.all(
        orderedIds.map((id, index) =>
          tx
            .update(apps)
            .set({ sortOrder: index, updatedAt: now })
            .where(and(eq(apps.id, id), eq(apps.userId, session.user.id)))
        )
      );
    });

    return { updated: orderedIds.length };
  }
);

// Bulk export apps as JSON
export const bulkExportApps = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids } = validateInput(bulkExportAppsSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    // Get the apps to export
    const appsToExport = await db.query.apps.findMany({
      where: and(inArray(apps.id, ids), eq(apps.userId, session.user.id)),
      with: {
        category: true,
        tags: {
          with: {
            tag: true,
          },
        },
      },
    });

    // Transform the data to a cleaner export format
    const exportData = appsToExport.map((app) => ({
      name: app.name,
      description: app.description,
      icon: app.icon,
      localUrl: app.localUrl,
      remoteUrl: app.remoteUrl,
      category: app.category?.name || null,
      tags: app.tags.map((t) => t.tag.name),
      healthCheckEnabled: app.healthCheckEnabled,
      healthCheckType: app.healthCheckType,
      healthCheckUrl: app.healthCheckUrl,
      notes: app.notes,
      pinned: app.pinned,
      sortOrder: app.sortOrder,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
    }));

    return { data: exportData };
  }
);

// Bulk update tags for apps
export const bulkUpdateTags = createServerFn({ method: "POST" }).handler(
  async (ctx: { data: unknown }) => {
    // Validate input
    const { ids, tagIds, mode } = validateInput(bulkUpdateTagsSchema, ctx.data);

    const { getDb } = await import("./get-db");
    const { eq, and, inArray } = await import("drizzle-orm");
    const { getAuthenticatedSession } = await import("./auth-utils.server");
    const { apps, appTags } = await import("@/database/schema");

    const db = await getDb();

    const session = await getAuthenticatedSession();

    // Verify apps belong to user
    const userApps = await db.query.apps.findMany({
      where: and(inArray(apps.id, ids), eq(apps.userId, session.user.id)),
    });
    const validIds = userApps.map((a) => a.id);
    if (!validIds.length) return { updated: 0 };

    return db.transaction(async (tx) => {
      if (mode === "replace") {
        // Remove existing tags first
        await tx.delete(appTags).where(inArray(appTags.appId, validIds));
      }

      // Add new tags
      if (tagIds.length > 0) {
        const newTagRelations: { appId: string; tagId: string }[] = [];
        for (const appId of validIds) {
          for (const tagId of tagIds) {
            newTagRelations.push({ appId, tagId });
          }
        }

        // Insert new tag relations (ignore duplicates for append mode)
        if (mode === "append") {
          // For append mode, get existing tags first
          const existingTags = await tx.query.appTags.findMany({
            where: inArray(appTags.appId, validIds),
          });
          const existingSet = new Set(existingTags.map((t) => `${t.appId}:${t.tagId}`));
          const toInsert = newTagRelations.filter((r) => !existingSet.has(`${r.appId}:${r.tagId}`));
          if (toInsert.length > 0) {
            await tx.insert(appTags).values(toInsert);
          }
        } else {
          await tx.insert(appTags).values(newTagRelations);
        }
      }

      // Update the updatedAt timestamp for all apps
      await tx
        .update(apps)
        .set({ updatedAt: new Date() })
        .where(inArray(apps.id, validIds));

      return { updated: validIds.length };
    });
  }
);

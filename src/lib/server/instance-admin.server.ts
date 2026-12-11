import { asc } from "drizzle-orm"

import { users } from "@/database/schema/auth"
import { getServerEnv } from "@/env/server"
import { getDb } from "./get-db"

/**
 * Whether a user is an instance admin: listed in ADMIN_EMAILS, or, when that
 * is unset, the oldest account (whoever set the instance up).
 */
export async function isInstanceAdmin(user: {
    id: string
    email: string
}): Promise<boolean> {
    const adminEmails = getServerEnv().ADMIN_EMAILS
    if (adminEmails.length > 0) {
        return adminEmails.includes(user.email.toLowerCase())
    }
    const db = await getDb()
    const [first] = await db
        .select({ id: users.id })
        .from(users)
        .orderBy(asc(users.createdAt), asc(users.id))
        .limit(1)
    return first?.id === user.id
}

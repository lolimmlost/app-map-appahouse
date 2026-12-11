CREATE TYPE "public"."health_check_type" AS ENUM('http', 'tcp', 'uptime_kuma');--> statement-breakpoint
CREATE TYPE "public"."integration_type" AS ENUM('uptime_kuma', 'radarr', 'sonarr', 'lidarr', 'jellyfin', 'docker', 'proxmox', 'portainer', 'glances', 'truenas', 'home_assistant', 'omni_chat');--> statement-breakpoint
CREATE TYPE "public"."health_bar_style" AS ENUM('dot', 'border', 'none');--> statement-breakpoint
CREATE TYPE "public"."view_type" AS ENUM('grid', 'list', 'compact');--> statement-breakpoint
CREATE TYPE "public"."widget_type" AS ENUM('clock', 'weather', 'system_stats', 'uptime_kuma', 'radarr', 'sonarr', 'lidarr', 'jellyfin', 'docker', 'truenas', 'iframe', 'bookmarks', 'notes', 'home_assistant', 'omni_chat');--> statement-breakpoint
CREATE TYPE "public"."share_type" AS ENUM('app', 'category');--> statement-breakpoint
CREATE TYPE "public"."sharing_permission" AS ENUM('view', 'view_health', 'view_urls', 'edit', 'full');--> statement-breakpoint
CREATE TYPE "public"."alert_severity" AS ENUM('info', 'warning', 'critical');--> statement-breakpoint
CREATE TYPE "public"."alert_status" AS ENUM('active', 'resolved', 'acknowledged', 'silenced');--> statement-breakpoint
CREATE TYPE "public"."alert_trigger_type" AS ENUM('status_change', 'consecutive_failures', 'response_time', 'integration_status');--> statement-breakpoint
CREATE TYPE "public"."notification_channel" AS ENUM('email', 'webhook', 'in_app');--> statement-breakpoint
CREATE TYPE "public"."dependency_type" AS ENUM('required', 'optional', 'weak');--> statement-breakpoint
CREATE TYPE "public"."api_key_scope" AS ENUM('read:apps', 'read:health', 'write:apps', 'read:categories', 'write:categories', 'read:integrations', 'write:integrations', 'trigger:health', 'read:analytics', 'admin');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean NOT NULL,
	"image" text,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp,
	"updated_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "app_tags" (
	"app_id" text NOT NULL,
	"tag_id" text NOT NULL,
	CONSTRAINT "app_tags_app_id_tag_id_pk" PRIMARY KEY("app_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "apps" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"icon" text,
	"local_url" text,
	"remote_url" text,
	"category_id" text,
	"user_id" text NOT NULL,
	"sort_order" integer DEFAULT 0,
	"pinned" boolean DEFAULT false,
	"health_check_enabled" boolean DEFAULT false,
	"health_check_type" "health_check_type" DEFAULT 'http',
	"health_check_url" text,
	"health_check_ttl" integer DEFAULT 60,
	"uptime_kuma_monitor_id" text,
	"docker_container_id" text,
	"truenas_app_id" text,
	"discovery_source" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#6b7280',
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"icon" text,
	"color" text DEFAULT '#6b7280',
	"sort_order" integer DEFAULT 0,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "integration_type" NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"api_key" text,
	"username" text,
	"password" text,
	"enabled" boolean DEFAULT true,
	"allow_insecure" boolean DEFAULT false,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"theme" text DEFAULT 'system',
	"custom_theme" jsonb,
	"default_view" "view_type" DEFAULT 'grid',
	"grid_columns" integer DEFAULT 4,
	"show_health_dots" boolean DEFAULT true,
	"health_bar_style" "health_bar_style" DEFAULT 'dot',
	"sidebar_collapsed" boolean DEFAULT false,
	"searxng_enabled" boolean DEFAULT false,
	"searxng_url" text
);
--> statement-breakpoint
CREATE TABLE "widgets" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "widget_type" NOT NULL,
	"integration_id" text,
	"position" jsonb DEFAULT '{"x":0,"y":0,"w":2,"h":2}'::jsonb NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb,
	"sort_order" integer DEFAULT 0,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"filters" jsonb NOT NULL,
	"is_default" boolean DEFAULT false,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "health_cache" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text NOT NULL,
	"response_time" integer,
	"error" text,
	"last_checked" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_shares" (
	"id" text PRIMARY KEY NOT NULL,
	"share_type" "share_type" DEFAULT 'app' NOT NULL,
	"app_id" text,
	"category_id" text,
	"owner_id" text NOT NULL,
	"shared_with_id" text NOT NULL,
	"permission" "sharing_permission" DEFAULT 'view' NOT NULL,
	"can_view" boolean DEFAULT true NOT NULL,
	"can_edit" boolean DEFAULT false NOT NULL,
	"can_see_health" boolean DEFAULT false NOT NULL,
	"can_access_remote_url" boolean DEFAULT false NOT NULL,
	"can_access_local_url" boolean DEFAULT false NOT NULL,
	"can_delete" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "unique_app_share" UNIQUE("app_id","shared_with_id"),
	CONSTRAINT "unique_category_share" UNIQUE("category_id","shared_with_id")
);
--> statement-breakpoint
CREATE TABLE "app_access_log" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"accessed_at" timestamp DEFAULT now() NOT NULL,
	"access_type" text DEFAULT 'click'
);
--> statement-breakpoint
CREATE TABLE "app_usage_metrics" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"date" timestamp NOT NULL,
	"access_count" integer DEFAULT 0 NOT NULL,
	"last_accessed_at" timestamp,
	"total_health_checks" integer DEFAULT 0,
	"successful_health_checks" integer DEFAULT 0,
	"failed_health_checks" integer DEFAULT 0,
	"total_response_time" integer DEFAULT 0,
	"min_response_time" integer,
	"max_response_time" integer,
	"uptime_percentage" real,
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "health_history" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text NOT NULL,
	"response_time" integer,
	"error" text,
	"checked_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alert_history" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"alert_rule_id" text,
	"alert_name" text NOT NULL,
	"trigger_type" "alert_trigger_type" NOT NULL,
	"severity" "alert_severity" NOT NULL,
	"app_id" text,
	"app_name" text,
	"integration_id" text,
	"integration_name" text,
	"status" "alert_status" DEFAULT 'active',
	"message" text NOT NULL,
	"details" jsonb,
	"resolved_at" timestamp,
	"resolved_by" text,
	"acknowledged_at" timestamp,
	"notifications_sent" jsonb,
	"triggered_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alert_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"enabled" boolean DEFAULT true,
	"trigger_type" "alert_trigger_type" NOT NULL,
	"app_id" text,
	"integration_id" text,
	"conditions" jsonb DEFAULT '{}'::jsonb,
	"severity" "alert_severity" DEFAULT 'warning',
	"channels" jsonb DEFAULT '{"inApp":true}'::jsonb,
	"cooldown_minutes" integer DEFAULT 15,
	"last_triggered_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "in_app_notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"alert_history_id" text,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"severity" "alert_severity" DEFAULT 'info',
	"link_type" text,
	"link_id" text,
	"read" boolean DEFAULT false,
	"read_at" timestamp,
	"dismissed" boolean DEFAULT false,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"global_enabled" boolean DEFAULT true,
	"email_enabled" boolean DEFAULT false,
	"email_address" text,
	"email_verified" boolean DEFAULT false,
	"webhook_enabled" boolean DEFAULT false,
	"webhook_url" text,
	"webhook_secret" text,
	"webhook_headers" jsonb,
	"in_app_enabled" boolean DEFAULT true,
	"in_app_sound" boolean DEFAULT true,
	"quiet_hours_enabled" boolean DEFAULT false,
	"quiet_hours_start" text,
	"quiet_hours_end" text,
	"timezone" text DEFAULT 'UTC',
	"digest_enabled" boolean DEFAULT false,
	"digest_frequency" text DEFAULT 'daily',
	"last_digest_sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "app_dependencies" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"depends_on_app_id" text NOT NULL,
	"dependency_type" "dependency_type" DEFAULT 'required' NOT NULL,
	"description" text,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_page_apps" (
	"id" text PRIMARY KEY NOT NULL,
	"status_page_id" text NOT NULL,
	"app_id" text NOT NULL,
	"sort_order" integer DEFAULT 0,
	"display_name" text,
	"public_description" text,
	"visible" boolean DEFAULT true NOT NULL,
	"group_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "unique_app_per_page" UNIQUE("status_page_id","app_id")
);
--> statement-breakpoint
CREATE TABLE "status_page_incidents" (
	"id" text PRIMARY KEY NOT NULL,
	"status_page_id" text NOT NULL,
	"app_id" text,
	"title" text NOT NULL,
	"message" text,
	"severity" text DEFAULT 'minor' NOT NULL,
	"status" text DEFAULT 'investigating' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"resolved_at" timestamp,
	"updates" jsonb DEFAULT '[]'::jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_pages" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"user_id" text NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"password" text,
	"access_token" text NOT NULL,
	"branding" jsonb DEFAULT '{}'::jsonb,
	"display_options" jsonb DEFAULT '{"showResponseTime":true,"showUptime":true,"showLastChecked":true,"showIncidents":true,"uptimePercentPeriod":"30d","groupByCategory":true,"layout":"list","refreshInterval":60}'::jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "unique_slug_per_user" UNIQUE("user_id","slug")
);
--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"user_id" text NOT NULL,
	"scopes" text DEFAULT 'read:apps,read:health' NOT NULL,
	"rate_limit_per_minute" integer DEFAULT 60,
	"rate_limit_per_hour" integer DEFAULT 1000,
	"enabled" boolean DEFAULT true,
	"expires_at" timestamp,
	"last_used_at" timestamp,
	"last_used_ip" text,
	"usage_count" integer DEFAULT 0,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_rate_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"api_key_id" text NOT NULL,
	"window_start" timestamp NOT NULL,
	"window_type" text NOT NULL,
	"request_count" integer DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE "api_request_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"api_key_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"method" text NOT NULL,
	"status_code" integer,
	"response_time" integer,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "link_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"icon" text,
	"sort_order" integer DEFAULT 0,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"icon" text,
	"description" text,
	"sort_order" integer DEFAULT 0,
	"group_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_tags" ADD CONSTRAINT "app_tags_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_tags" ADD CONSTRAINT "app_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_cache" ADD CONSTRAINT "health_cache_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_cache" ADD CONSTRAINT "health_cache_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_shares" ADD CONSTRAINT "app_shares_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_shares" ADD CONSTRAINT "app_shares_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_shares" ADD CONSTRAINT "app_shares_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_shares" ADD CONSTRAINT "app_shares_shared_with_id_users_id_fk" FOREIGN KEY ("shared_with_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_access_log" ADD CONSTRAINT "app_access_log_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_access_log" ADD CONSTRAINT "app_access_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_usage_metrics" ADD CONSTRAINT "app_usage_metrics_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_usage_metrics" ADD CONSTRAINT "app_usage_metrics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_history" ADD CONSTRAINT "health_history_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_history" ADD CONSTRAINT "health_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_history" ADD CONSTRAINT "alert_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_history" ADD CONSTRAINT "alert_history_alert_rule_id_alert_rules_id_fk" FOREIGN KEY ("alert_rule_id") REFERENCES "public"."alert_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_history" ADD CONSTRAINT "alert_history_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_history" ADD CONSTRAINT "alert_history_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_alert_history_id_alert_history_id_fk" FOREIGN KEY ("alert_history_id") REFERENCES "public"."alert_history"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_dependencies" ADD CONSTRAINT "app_dependencies_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_dependencies" ADD CONSTRAINT "app_dependencies_depends_on_app_id_apps_id_fk" FOREIGN KEY ("depends_on_app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_dependencies" ADD CONSTRAINT "app_dependencies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_apps" ADD CONSTRAINT "status_page_apps_status_page_id_status_pages_id_fk" FOREIGN KEY ("status_page_id") REFERENCES "public"."status_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_apps" ADD CONSTRAINT "status_page_apps_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_incidents" ADD CONSTRAINT "status_page_incidents_status_page_id_status_pages_id_fk" FOREIGN KEY ("status_page_id") REFERENCES "public"."status_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_page_incidents" ADD CONSTRAINT "status_page_incidents_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_pages" ADD CONSTRAINT "status_pages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_rate_limits" ADD CONSTRAINT "api_rate_limits_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_request_logs" ADD CONSTRAINT "api_request_logs_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_groups" ADD CONSTRAINT "link_groups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_group_id_link_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."link_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_shares_owner_idx" ON "app_shares" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "app_shares_shared_with_idx" ON "app_shares" USING btree ("shared_with_id");--> statement-breakpoint
CREATE INDEX "app_shares_app_idx" ON "app_shares" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "app_shares_category_idx" ON "app_shares" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "app_access_log_app_id_idx" ON "app_access_log" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "app_access_log_user_id_idx" ON "app_access_log" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "app_access_log_accessed_at_idx" ON "app_access_log" USING btree ("accessed_at");--> statement-breakpoint
CREATE INDEX "app_access_log_user_app_idx" ON "app_access_log" USING btree ("user_id","app_id");--> statement-breakpoint
CREATE INDEX "app_usage_metrics_app_id_idx" ON "app_usage_metrics" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "app_usage_metrics_user_id_idx" ON "app_usage_metrics" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "app_usage_metrics_date_idx" ON "app_usage_metrics" USING btree ("date");--> statement-breakpoint
CREATE INDEX "app_usage_metrics_user_date_idx" ON "app_usage_metrics" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "app_usage_metrics_app_date_idx" ON "app_usage_metrics" USING btree ("app_id","date");--> statement-breakpoint
CREATE INDEX "health_history_app_id_idx" ON "health_history" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "health_history_user_id_idx" ON "health_history" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "health_history_checked_at_idx" ON "health_history" USING btree ("checked_at");--> statement-breakpoint
CREATE INDEX "health_history_app_checked_at_idx" ON "health_history" USING btree ("app_id","checked_at");--> statement-breakpoint
CREATE INDEX "alert_history_user_id_idx" ON "alert_history" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "alert_history_alert_rule_id_idx" ON "alert_history" USING btree ("alert_rule_id");--> statement-breakpoint
CREATE INDEX "alert_history_status_idx" ON "alert_history" USING btree ("status");--> statement-breakpoint
CREATE INDEX "alert_history_triggered_at_idx" ON "alert_history" USING btree ("triggered_at");--> statement-breakpoint
CREATE INDEX "alert_rules_user_id_idx" ON "alert_rules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "alert_rules_app_id_idx" ON "alert_rules" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "alert_rules_enabled_idx" ON "alert_rules" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "in_app_notifications_user_id_idx" ON "in_app_notifications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "in_app_notifications_read_idx" ON "in_app_notifications" USING btree ("read");--> statement-breakpoint
CREATE INDEX "in_app_notifications_created_at_idx" ON "in_app_notifications" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "status_page_apps_page_idx" ON "status_page_apps" USING btree ("status_page_id");--> statement-breakpoint
CREATE INDEX "status_page_apps_app_idx" ON "status_page_apps" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "status_page_incidents_page_idx" ON "status_page_incidents" USING btree ("status_page_id");--> statement-breakpoint
CREATE INDEX "status_page_incidents_app_idx" ON "status_page_incidents" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "status_page_incidents_status_idx" ON "status_page_incidents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "status_pages_user_idx" ON "status_pages" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "status_pages_slug_idx" ON "status_pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "status_pages_access_token_idx" ON "status_pages" USING btree ("access_token");
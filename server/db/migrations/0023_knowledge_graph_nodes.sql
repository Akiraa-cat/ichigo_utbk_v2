CREATE TABLE "knowledge_graph_nodes" (
	"node_id" text PRIMARY KEY NOT NULL,
	"parent_id" text,
	"level" integer NOT NULL,
	"is_atom" boolean NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"is_current_source" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	CONSTRAINT "knowledge_graph_nodes_level_chk" CHECK ("knowledge_graph_nodes"."level" >= 1),
	CONSTRAINT "knowledge_graph_nodes_parent_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."knowledge_graph_nodes"("node_id") ON DELETE restrict ON UPDATE cascade
);
--> statement-breakpoint
CREATE INDEX "knowledge_graph_nodes_parent_idx" ON "knowledge_graph_nodes" USING btree ("parent_id");
--> statement-breakpoint
CREATE INDEX "knowledge_graph_nodes_atom_idx" ON "knowledge_graph_nodes" USING btree ("is_atom");

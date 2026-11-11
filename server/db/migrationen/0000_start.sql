CREATE TABLE `benutzer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`anmeldename` text NOT NULL,
	`name` text NOT NULL,
	`passwort_hash` text NOT NULL,
	`ist_admin` integer DEFAULT false NOT NULL,
	`erstellt_am` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `benutzer_anmeldename_unique` ON `benutzer` (`anmeldename`);--> statement-breakpoint
CREATE TABLE `buchungen` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`buch_id` integer NOT NULL,
	`nr` integer NOT NULL,
	`datum` text NOT NULL,
	`beleg` text DEFAULT '' NOT NULL,
	`beschreibung` text NOT NULL,
	`kategorie` text DEFAULT '' NOT NULL,
	`mwst_satz` integer NOT NULL,
	`richtung` text NOT NULL,
	`betrag` integer NOT NULL,
	`storno_von` integer,
	`festgeschrieben_am` text,
	`geloescht_am` text,
	`erstellt_von` integer NOT NULL,
	`erstellt_am` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`geaendert_am` text,
	FOREIGN KEY (`buch_id`) REFERENCES `kassenbuecher`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`erstellt_von`) REFERENCES `benutzer`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `buchungen_buch_nr` ON `buchungen` (`buch_id`,`nr`);--> statement-breakpoint
CREATE TABLE `kassenbuecher` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`benutzer_id` integer NOT NULL,
	`name` text NOT NULL,
	`firma` text DEFAULT '' NOT NULL,
	`inhaber` text DEFAULT '' NOT NULL,
	`strasse` text DEFAULT '' NOT NULL,
	`plz` text DEFAULT '' NOT NULL,
	`ort` text DEFAULT '' NOT NULL,
	`festgeschrieben_bis` text,
	`erstellt_am` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`benutzer_id`) REFERENCES `benutzer`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `protokoll` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`buch_id` integer NOT NULL,
	`buchung_id` integer,
	`benutzer_id` integer NOT NULL,
	`zeitpunkt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`aktion` text NOT NULL,
	`vorher` text,
	`nachher` text,
	FOREIGN KEY (`buch_id`) REFERENCES `kassenbuecher`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`benutzer_id`) REFERENCES `benutzer`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sitzungen` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`benutzer_id` integer NOT NULL,
	`laeuft_ab` text NOT NULL,
	FOREIGN KEY (`benutzer_id`) REFERENCES `benutzer`(`id`) ON UPDATE no action ON DELETE cascade
);

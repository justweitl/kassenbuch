ALTER TABLE `rechnungen` ADD `preis_basis` text DEFAULT 'netto' NOT NULL;--> statement-breakpoint
ALTER TABLE `rechnungsprofile` ADD `preis_basis` text DEFAULT 'netto' NOT NULL;--> statement-breakpoint
ALTER TABLE `vorlagen` ADD `preis_basis` text DEFAULT 'netto' NOT NULL;
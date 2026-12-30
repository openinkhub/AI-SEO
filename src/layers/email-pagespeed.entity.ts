import { Column, Entity, PrimaryColumn } from 'typeorm';

// Email Marketing: the latest Google PageSpeed Insights result (mobile) of a link, kept so the reports can show it later.
@Entity('email_pagespeed')
export class EmailPageSpeed {
  @PrimaryColumn({ type: 'varchar', length: 40 }) urlKey: string;
  @Column({ type: 'varchar', length: 700 }) url: string;
  @Column({ type: 'datetime' }) capturedAt: Date;
  // JSON text: { strategy, scores: { performance, accessibility, bestPractices, seo }, metrics: [{ label, value }] }
  @Column({ type: 'longtext' }) data: string;
}

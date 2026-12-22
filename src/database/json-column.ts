import { ColumnOptions } from 'typeorm';

// JSON stored in a LONGTEXT column. TypeORM's native `json` type is a trap on MariaDB (Hostinger): the server keeps JSON as LONGTEXT, TypeORM decides at every
// start that the type changed and DROPS + re-adds the column, wiping the data (Guest Post sheet details, metrics, live data, blog comments). LONGTEXT is the same
// on MySQL and MariaDB, so nothing is ever re-created.
export const jsonText: ColumnOptions = {
  type: 'longtext',
  nullable: true,
  transformer: {
    to: (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v)),
    from: (v: unknown) => {
      if (v === null || v === undefined) return null;
      if (typeof v !== 'string') return v; // a driver that already parsed it
      try { return JSON.parse(v); } catch { return null; }
    },
  },
};

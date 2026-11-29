import { migrate, pool } from './index'

await migrate()
console.log('Baza je spremna.')
await pool.end()

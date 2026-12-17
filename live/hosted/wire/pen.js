import { driver } from './connection.js'
const pen = await driver('pen')
// Load before the click so Bluetooth still has user activation.
export const connectPen = pen?.connectPen

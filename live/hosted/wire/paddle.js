import { driver } from './connection.js'
const paddle = await driver('paddle')
export const readPaddleLabel =
  paddle?.readPaddleLabel ||
  (async () => {
    throw Error('Connect the Mac companion to read handwriting.')
  })

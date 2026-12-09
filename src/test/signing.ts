import { fireEvent } from '@testing-library/react'

/** PNG de 1×1: lo que «dibuja» el recuadro de firma en las pruebas (jsdom no pinta canvas). */
export const TEST_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

/** Firma en un recuadro: un trazo corto con el puntero. */
export function signOn(canvas: HTMLElement) {
  fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 })
  fireEvent.pointerMove(canvas, { clientX: 40, clientY: 30, pointerId: 1 })
  fireEvent.pointerUp(canvas, { clientX: 40, clientY: 30, pointerId: 1 })
}

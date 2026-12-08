/**
 * Creates a Blob object representing the image contained in the canvas.
 * @param canvas The canvas to get the blob from
 * @param type A string indicating the image format. The default type is image/png; that type is also used if the given type isn't supported.
 * @param quality A Number between 0 and 1 indicating the image quality to be used when creating images using file formats that support lossy compression (such as image/jpeg or image/webp). A user agent will use its default quality value if this option is not specified, or if the number is outside the allowed range.
 * @returns
 */
export async function canvasToBlobPromise(canvas: HTMLCanvasElement, type?: string, quality?: number): Promise<Blob | null> {
	return new Promise<Blob | null>((resolve) => {
		canvas.toBlob(
			blob => resolve(blob),
			type,
			quality
		);
	});
}

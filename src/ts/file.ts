export function saveFile(file: File): void {
	const link = document.createElement('a');
	link.setAttribute('href', URL.createObjectURL(file));
	link.setAttribute('download', file.name);

	link.click();
}

/**
 * Clean the filename: turn into lower case, turn space into underscore, remove every character outside [a-z0-9_.]
 * @param filename The filename to clean
 */
export function cleanFileName(filename: string): string {
	return filename.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s/g, '_').replace(/[^a-z0-9_.]/g, '');
}

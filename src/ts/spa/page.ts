
export abstract class Page<T = any> {
	readonly path: string;
	abstract htmlElement: HTMLElement | ShadowRoot;

	constructor(path: string) {
		this.path = path;
	}

	abstract activated(params?: T): Promise<void>;
	abstract deactivated(): Promise<void>;
}

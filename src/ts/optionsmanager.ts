import { vec2 } from 'gl-matrix';
import { contentCopySVG } from 'harmony-svg';
import { JSONArray, JSONObject } from 'harmony-types';
import { I18n, createElement, createShadowRoot, hide, show } from 'harmony-ui';
import { errorOnce, setTimeoutPromise } from 'harmony-utils';
import optionsManagerCSS from '../css/optionsmanager.css';

export type OptionsManagerOptionType = 'array' | 'boolean' | 'color' | 'integer' | 'json' | 'list' | 'map' | 'number' | 'range' | 'shortcut' | 'string' | 'ternary' | 'vec2' | 'vec3';

export type DatalistElement = string | number | [string, string];
export type Option = { name: string, editable: boolean, type: OptionsManagerOptionType, defaultValue?: string, datalist?: DatalistElement[], context?: string, protected?: boolean };
export type OptionValue = string | number | boolean | bigint | OptionMap | null | undefined | vec2 | string[] | number[] | string[] | JSONObject | JSONArray;
export type OptionMap = { [key: string]: OptionValue };
export type SubOption = Record<string, Option>;
export type OptionJSON = { name: string, editable: boolean, type: string, default?: string, datalist?: DatalistElement[], context?: string, protected?: boolean };

// Same as CustomEventInit with required detail
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface OptionsManagerEventInit<T = any> extends EventInit {
	detail: T;
}

export class OptionsManagerEvents {
	static readonly #eventTarget = new EventTarget();

	static addEventListener(type: string, callback: (evt: CustomEvent<OptionsManagerEvent<OptionValue>>) => void, options?: AddEventListenerOptions | boolean): void {
		this.#eventTarget.addEventListener(type, callback as (evt: Event) => void, options);
	}

	static dispatchEvent(type: string, options?: OptionsManagerEventInit<OptionsManagerEvent<OptionValue>>): boolean {
		return this.#eventTarget.dispatchEvent(new CustomEvent<OptionsManagerEvent<OptionValue>>(type, options));
	}

	static removeEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: EventListenerOptions | boolean): void {
		this.#eventTarget.removeEventListener(type, callback, options);
	}
}

export type OptionsManagerEvent<T extends OptionValue> = {
	name: string;
	value: T;
	wildcard?: string;
	context?: string;
}

type OptionsManagerInitParams = {
	url?: string;
	json?: JSONObject;
}

export class OptionsManager {
	static #defaultValues = new Map<string, Option>();
	static #currentValues = new Map<string, OptionValue>();
	static #categories = new Map<string, Option[]>();
	static #dirtyCategories = true;
	static #initPromiseResolve?: (value?: unknown) => void;
	static #initPromise = new Promise((resolve) => this.#initPromiseResolve = resolve);
	static #currentFilter = '';
	static #optionsManagerRows = new Set<HTMLElement>();
	static #htmlOptionsTable?: HTMLTableElement;
	static #htmlOptionsManagerContentThead?: HTMLElement;
	static #uniqueId = 0;
	static #shadowRoot?: ShadowRoot;
	static logException = false;

	static {
		this.#defaultValues[Symbol.iterator] = function* (): MapIterator<[string, Option]> {
			yield* [...this.entries()].sort(
				(a, b) => { return a[0] < b[0] ? -1 : 1; }
			);
		}
	}

	static async init(parameters: OptionsManagerInitParams): Promise<void> {
		if (parameters.url) {
			await this.#initFromURL(parameters.url);
		} else if (parameters.json) {
			this.#initFromJSON(parameters.json);
		}
	}

	static async #initFromURL(url: string): Promise<void> {
		const response = await fetch(url);
		this.#initFromJSON(await response.json() as JSONObject);
	}

	static #initFromJSON(json: JSONObject): void {
		if (json) {
			if (json.categories) {
				(json.categories as string[]).forEach((category: string) => this.#addCategory(category));
			}
			this.#addCategory('');
			if (json.options) {
				(json.options as Option[]).forEach((option: Option) => this.#addOption(option));
			}
			if (this.#initPromiseResolve) {
				this.#initPromiseResolve();
			}
		}
	}

	static #addCategory(name: string): void {
		this.#categories.set(name.toLowerCase(), []);
		this.#dirtyCategories = true;
	}

	static #refreshCategories(): void {
		if (this.#dirtyCategories) {
			for (const [, category] of this.#categories) {
				category.length = 0;
			}

			for (const [optionName, option] of this.#defaultValues) {
				let maxLength = -1;
				let cat = null;
				for (const [categoryName, category] of this.#categories) {
					if (categoryName.length > maxLength) {
						if (optionName.startsWith(categoryName) || categoryName === '') {
							maxLength = categoryName.length;
							cat = category;
						}
					}
				}
				if (cat !== null) {
					cat.push(option);
				}
			}
		}
		this.#dirtyCategories = false;
	}

	static #addOption(option: OptionJSON): void {
		if (!option) { return; }
		const name = option.name.toLowerCase();

		const type = option.type as OptionsManagerOptionType/*TODO; check value*/;
		const defaultValue = option.default;
		const datalist = option.datalist;
		const editable = option.editable;
		const context = option.context;
		const protec = option.protected;
		const dv: Option = this.#defaultValues.get(name) || { name: '', editable: true, type: 'string' };
		this.#defaultValues.set(name, dv);
		dv.name = name;
		if (type !== undefined) {
			dv.type = type;
		}
		if (defaultValue !== undefined) {
			dv.defaultValue = defaultValue;
		}
		if (datalist !== undefined) {
			dv.datalist = datalist;
		}
		if (editable !== undefined) {
			dv.editable = editable;
		}
		if (context !== undefined) {
			dv.context = context;
		}
		if (protec !== undefined) {
			dv.protected = protec;
		}

		try {
			if (typeof localStorage != 'undefined') {
				const value = this.getItem(name);
				if (value === undefined) {
					this.setItem(name, defaultValue);
				} else {
					this.setItem(name, value);
				}
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static setItem(name: string, value: OptionValue): void {
		try {
			if (typeof localStorage != 'undefined') {
				// Note: undefined is stored as 'undefined', which is not valid JSON: see getItem()
				localStorage.setItem(name, JSON.stringify(value));
				if (this.#currentValues.has(name)) {
					if (value == this.#currentValues.get(name)) {
						return;
					}
				}
				this.#currentValues.set(name, value);
				this.#valueChanged(name, value);
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static async getSubItem(name: string, subName: string): Promise<OptionValue> {
		try {
			const option = await this.getOption(name);
			if (option && option.type == 'map') {
				const map = this.#currentValues.get(name) ?? {};
				if (map && (typeof map == 'object')) {
					return (map as OptionMap)[subName];
				}
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static async setSubItem(name: string, subName: string, value: OptionValue): Promise<void> {
		try {
			const option = await this.getOption(name);
			if (option && option.type == 'map') {
				const map = this.#currentValues.get(name) ?? {};

				if ((map as OptionMap)[subName] == value) {
					return;
				}
				(map as OptionMap)[subName] = value;
				this.#valueChanged(name, map);

				localStorage.setItem(name, JSON.stringify(map));
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static removeSubItem(name: string, subName: string): void {
		try {
			const map = this.#currentValues.get(name) ?? {};
			if (map && (typeof map == 'object')) {
				delete (map as OptionMap)[subName];
				this.#valueChanged(name, map);
				localStorage.setItem(name, JSON.stringify(map));
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static #valueChanged(name: string, value: OptionValue): void {
		const option = this.#defaultValues.get(name);
		if (!option) {
			return;
		}
		const context = option.context;
		OptionsManagerEvents.dispatchEvent(name, { detail: { name, value, context } });
		let lastIndex = name.lastIndexOf('.');
		while (lastIndex != -1) {
			const wildCardName = name.slice(0, lastIndex);
			OptionsManagerEvents.dispatchEvent(wildCardName + '.*', { detail: { name, value, context, wildcard: name.slice(lastIndex + 1) } });
			lastIndex = name.lastIndexOf('.', lastIndex - 1);
		}

		OptionsManagerEvents.dispatchEvent('*', { detail: { name, value, context } });
	}

	static getItem(name: string): OptionValue {
		try {
			if (typeof localStorage != 'undefined') {
				const value = localStorage.getItem(name);
				if (value) {
					if (value == 'undefined') {
						// 'undefined' is not valid JSON
						return undefined;
					}
					return JSON.parse(value) as OptionValue;
				}
			}
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
		if (this.#defaultValues.get(name)) {
			return this.#defaultValues.get(name)?.defaultValue;
		}
	}

	static removeItem(name: string): void {
		this.#defaultValues.delete(name);
		try {
			if (typeof localStorage != 'undefined') {
				localStorage.removeItem(name);
			}
			this.#currentValues.delete(name);
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static resetItem(name: string): void {
		const item = this.#defaultValues.get(name);
		if (item) {
			const defaultValue = item.defaultValue;
			this.#currentValues.delete(name);
			this.setItem(name, defaultValue);
		}
	}

	static resetItems(names: string[]): void {
		for (const name of names) {
			this.resetItem(name);
		}
	}

	static resetAllItems(): void {
		for (const [item, option] of this.#defaultValues) {
			if (option.protected) {
				continue;
			}
			this.resetItem(item);
		}
	}

	static clear(): void {
		this.#defaultValues.clear();
		try {
			if (typeof localStorage != 'undefined') {
				localStorage.clear();
			}
			this.#currentValues.clear();
		} catch (exception) {
			if (this.logException) {
				console.error(exception);
			}
		}
	}

	static #filter(filter: string): void {
		this.#currentFilter = String(filter).toLowerCase();
		this.#applyFilter();
	}

	static #applyFilter(): void {
		for (const row of this.#optionsManagerRows) {
			//let row = i[0];
			const optionName = row.getAttribute('user-data-option-name')?.toLowerCase();
			if (!optionName) {
				continue;
			}

			if (!this.#currentFilter || optionName.indexOf(this.#currentFilter) != -1) {
				row.style.display = '';
			} else {
				row.style.display = 'none';
			}
		}
	}

	static #initPanel(): void {
		this.#shadowRoot = createShadowRoot('options-manager', {
			parent: document.body,
			adoptStyle: optionsManagerCSS,
			events: {
				click: () => hide(this.#shadowRoot?.host as HTMLElement)
			}
		});
		I18n.observeElement(this.#shadowRoot);

		const optionsManagerInner = createElement('div', {
			id: 'options-manager-inner',
			draggable: true,
			'data-left': 0,
			'data-top': 0,
			parent: this.#shadowRoot,
			events: {
				click: (event: MouseEvent) => event.stopPropagation(),
				dragstart: (event: MouseEvent) => handleDragStart(event),
				dragend: (event: MouseEvent) => handleDragEnd(event),
			}
		});

		const handleDragStart = function (event: MouseEvent): void {
			const target = event.target as HTMLElement;

			target?.setAttribute('data-drag-start-layerx', String(event.layerX));
			target?.setAttribute('data-drag-start-layery', String(event.layerY));
		};

		const handleDragEnd = function (event: MouseEvent): void {
			const target = event.target as HTMLElement;

			const startEventX = Number(target.getAttribute('data-drag-start-layerx'));
			const startEventY = Number(target.getAttribute('data-drag-start-layery'));

			target.style.left = (event.layerX - startEventX) + 'px';
			target.style.top = (event.layerY - startEventY) + 'px';

			const dataTop = Number(target.getAttribute('data-top')) + (event.layerY - startEventY);
			const dataLeft = Number(target.getAttribute('data-left')) + (event.layerX - startEventX);

			target.style.left = dataLeft + 'px';
			target.style.top = dataTop + 'px';

			optionsManagerInner.setAttribute('data-left', String(dataLeft));
			optionsManagerInner.setAttribute('data-top', String(dataTop));
		};

		createElement('h1', { id: 'options-manager-title', i18n: '#manage_options', parent: optionsManagerInner });

		createElement('input', {
			id: 'options-manager-inner-filter',
			i18n: { placeholder: '#filter', },
			parent: optionsManagerInner,
			events: {
				input: (event: Event) => this.#filter((event.target as HTMLInputElement).value)
			}
		});

		this.#htmlOptionsTable = createElement('table', { parent: optionsManagerInner }) as HTMLTableElement;
		this.#htmlOptionsManagerContentThead = createElement('thead', { parent: this.#htmlOptionsTable });
	}

	static #populateOptionRow(option: Option): HTMLElement {
		const htmlRow = createElement('tr');
		const htmlResetButtonCell = createElement('td');
		const htmlOptionNameCell = createElement('td', {
			childs: [
				createElement('span', {
					class: 'copy-button',
					innerHTML: contentCopySVG,
					// eslint-disable-next-line @typescript-eslint/no-misused-promises
					$click: async () => {
						try {
							await navigator.clipboard.writeText(option.name);
							htmlOptionNameCell.classList.add('flash-ok');
							await setTimeoutPromise(1500);
							htmlOptionNameCell.classList.remove('flash-ok');
							// eslint-disable-next-line @typescript-eslint/no-unused-vars
						} catch (e) {
							htmlOptionNameCell.classList.add('flash-error');
							await setTimeoutPromise(1500);
							htmlOptionNameCell.classList.remove('flash-error');
						}
					},
				}),
				option.name,
			]
		});
		const htmlDefaultValueCell = createElement('td');
		const htmlUserValueCell = createElement('td');

		const myValue = this.getItem(option.name);

		this.#fillCell(htmlDefaultValueCell, option.type, option.defaultValue);

		createElement('button', {
			class: 'options-manager-button',
			i18n: '#reset',
			parent: htmlResetButtonCell,
			events: {
				click: () => { this.resetItem(option.name); this.#refreshPanel(); }
			}
		});

		const valueEdit = this.#createInput(option.name, this.#defaultValues.get(option.name), myValue, htmlResetButtonCell);
		if (valueEdit) {
			htmlUserValueCell.appendChild(valueEdit);
			htmlRow.append(htmlResetButtonCell, htmlOptionNameCell, htmlDefaultValueCell, htmlUserValueCell);
		}
		return htmlRow;
	}

	static #populateMapOptionRow(option: Option): HTMLElement {
		const htmlRow = createElement('tbody', { innerHTML: `<td></td><td colspan='3'>${option.name}</td>` });

		const userValue = this.getItem(option.name);
		if (userValue && typeof userValue === 'object') {
			for (const key in (userValue as OptionMap)) {
				const htmlSubRow = createElement('tr', { parent: htmlRow });
				const value = (userValue as OptionMap)[key];

				const htmlRemoveButtonCell = createElement('td');
				const htmlSubNameCell = createElement('td', { innerHTML: key });
				const htmlSubValueCell = createElement('td');
				htmlSubRow.append(htmlRemoveButtonCell, htmlSubNameCell, htmlSubValueCell);

				createElement('input', { value: JSON.stringify(value), parent: htmlSubValueCell });
			}
		}
		return htmlRow;
	}

	static #addOptionRow(option: Option): HTMLElement | null {
		if (option.editable === false) {
			return null;
		}

		let htmlRow;
		if (option.type == 'map') {
			htmlRow = this.#populateMapOptionRow(option);
		} else {
			htmlRow = this.#populateOptionRow(option);
		}

		htmlRow.setAttribute('user-data-option-name', option.name);

		return htmlRow;
	}

	static #refreshPanel(): void {
		this.#refreshCategories();
		if (this.#htmlOptionsManagerContentThead) {
			this.#htmlOptionsManagerContentThead.innerText = '';
			this.#htmlOptionsManagerContentThead.append(
				createElement('th', {
					child: createElement('button', {
						class: 'options-manager-button',
						i18n: '#reset_all',
						events: {
							click: () => { this.resetAllItems(); this.#refreshPanel(); }
						}
					})
				}),
				createElement('th', { i18n: '#option_name' }),
				createElement('th', { i18n: '#option_default_value' }),
				createElement('th', { i18n: '#option_user_value' }),
			);
		}

		for (const row of this.#optionsManagerRows) {
			row.remove();
		}
		this.#optionsManagerRows.clear();

		for (const [, category] of this.#categories) {
			for (const option of category) {
				const htmlRow = this.#addOptionRow(option);
				if (htmlRow) {
					this.#optionsManagerRows.add(htmlRow);
					this.#htmlOptionsTable?.append(htmlRow);
				}
			}
		}
		I18n.i18n();
		this.#applyFilter();
	}

	static #fillCell(cell: HTMLElement, type: string, value?: string): void {
		switch (type) {
			case 'string':
				if (value) {
					cell.innerText = value;
				}
				break;
			case 'shortcut':
				if (value) {
					const arr = value.split('+');
					for (const key of arr) {
						createElement('kbd', {
							innerText: key,
							parent: cell,
						});
					}
					//cell.innerHTML = value;
				}
				break;
			default:
				if (value) {
					cell.innerText = value;
				}
		}
	}

	static #getUniqueId(): string {
		return 'options-manager-' + (this.#uniqueId++);
	}

	static #createInput(optionName: string, option: Option | undefined, value: OptionValue, resetButton: HTMLElement): HTMLElement | null {
		if (!option) {
			return null;
		}
		const showHideResetButton = (): void => {
			let defaultValue = this.#defaultValues.get(optionName)?.defaultValue;
			defaultValue = defaultValue === undefined ? undefined : JSON.stringify(defaultValue);
			let optionValue = this.getItem(optionName);
			optionValue = optionValue === null ? null : JSON.stringify(optionValue);
			if ((optionValue) != defaultValue) {
				resetButton.style.opacity = '';
			} else {
				resetButton.style.opacity = '0';
			}
		}

		let htmlElement: HTMLElement;
		switch (option.type) {
			case 'number':
			case 'integer':
				htmlElement = createElement('input', {
					value: JSON.stringify(value),
					events: {
						change: (event: Event) => {
							const value = (event.target as HTMLInputElement).value.trim();
							this.setItem(optionName, value === '' ? null : Number(value));
							showHideResetButton();
						}
					}
				});
				break;
			/*
		case 'object':
			htmlElement = createElement('input', {
				value: JSON.stringify(value),
				events: {
					change: (event: Event) => { this.setItem(optionName, JSON.parse((event.target as HTMLInputElement).value) as OptionValue); showHideResetButton(); }
				}
			});
			break;
			*/
			case 'boolean':
				htmlElement = createElement('input', {
					type: 'checkbox',
					checked: value as boolean,
					events: {
						change: (event: Event) => { this.setItem(optionName, (event.target as HTMLInputElement).checked); showHideResetButton(); }
					}
				});
				break;
			case 'ternary':
				htmlElement = createElement('select', {
					events: {
						change: (event: Event) => {
							let value;
							switch ((event.target as HTMLSelectElement).value) {
								case '0':
									value = false;
									break;
								case '1':
									value = true;
									break;
							}
							this.setItem(optionName, value);
							showHideResetButton();
						}
					}
				});
				for (const o of ['', 0, 1]) {
					createElement('option', { innerHTML: String(o), parent: htmlElement });
				}
				let v = '';
				switch (value) {
					case undefined:
						v = '';
						break;
					case false:
						v = '0';
						break;
					case true:
						v = '1';
						break;
				}

				(htmlElement as HTMLSelectElement).value = v;
				break;
			case 'list':
				this.#getUniqueId();
				htmlElement = createElement('select', {
					value: JSON.stringify(value),
					events: {
						change: (event: Event) => { this.setItem(optionName, (event.target as HTMLSelectElement).value); showHideResetButton(); }
					}
				});
				if (option.datalist) {
					for (const o of option.datalist) {
						if (typeof o === 'string' || typeof o === 'number' || o === undefined || o === null) {
							createElement('option', { innerText: String(o), parent: htmlElement });
						} else {
							// array
							createElement('option', { innerText: o[0], parent: htmlElement, value: o[1] });
						}
					}
				}
				(htmlElement as HTMLSelectElement).value = value as string;
				break;
			case 'vec2':
				htmlElement = createElement('input', {
					value: value as string,
					events: {
						change: (event: Event) => { this.setItem(optionName, (readVec2Value((event.target as HTMLSelectElement).value))); showHideResetButton(); }
					}
				});
				break;
			/*case 'editablelist':
				let dataListId = OptionsManager.#getUniqueId();
				htmlElement = createElement('input');
				let datalist = createElement('datalist');
				datalist.id = dataListId;
				htmlElement.setAttribute('list', dataListId);
				document.body.appendChild(datalist);
				if (option.datalist) {
					for(let o of option.datalist) {
						let htmlOption = createElement('option');
						datalist.appendChild(htmlOption);
						htmlOption.innerHTML = o;
					}
				}
				htmlElement.addEventListener('change', event => {this.setItem(optionName, event.target.value);showHideResetButton();});
				break;*/
			/*			case 'vec4':
							htmlElement = createElement('input');
							htmlElement.value = value;//value.join(',');
							function readValue(value) {
								let v = value.split(',');
								if (v.length == 4) {
									return quat.fromValues(v[0] * 1, v[1] * 1, v[2] * 1, v[3] * 1);
								}
								return null;
							}
							htmlElement.addEventListener('change', event => {this.setItem(optionName, (readValue(event.target.value)));showHideResetButton();});
							break;*/
			case 'string':
			case 'color':
			default:
				errorOnce('Unsupported option type: ' + option.type);
				htmlElement = createElement('input', {
					value: value as string,
					events: {
						change: (event: Event) => { this.setItem(optionName, ((event.target as HTMLInputElement).value)); showHideResetButton(); }
					}
				});
				break;
		}
		showHideResetButton();
		return htmlElement;
	}

	static showOptionsManager(): void {
		if (!this.#shadowRoot) {
			this.#initPanel();
		}
		this.#refreshPanel();
		show(this.#shadowRoot?.host as (HTMLElement | undefined));
	}

	static async getOptionsPerType(type: string): Promise<Map<string, OptionValue>> {
		await this.#initPromise;
		const ret = new Map<string, OptionValue>();

		for (const option of this.#defaultValues.values()) {
			if (option.type == type) {
				const optionName = option.name;
				ret.set(optionName, this.#currentValues.get(optionName));
			}
		}
		return ret;
	}

	static async getOption(name: string): Promise<Option | undefined> {
		await this.#initPromise;
		return this.#defaultValues.get(name);
	}

	static async getOptionType(name: string): Promise<string | undefined> {
		await this.#initPromise;
		return this.#defaultValues.get(name)?.type;
	}

	static async getList(name: string): Promise<DatalistElement[] | undefined> {
		await this.#initPromise;
		const option = this.#defaultValues.get(name);
		if (option && option.type == 'list') {
			return option.datalist;
		}
	}
}

function readVec2Value(value: string): vec2 | null {
	const v = value.split(',');
	if (v.length == 2) {
		return vec2.fromValues(Number(v[0]), Number(v[1]));
	}
	return null;
}

type Props = {
    class?: string;
    onclick?: (event: MouseEvent) => void;
    onsubmit?: (event: SubmitEvent) => void;
    [name: string]: unknown;
};

/** Creates an element. Strings are always added as text, since many of them come from Reddit users. */
export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props: Props,
    ...children: (Node | string | undefined)[]
): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (typeof value === "function") {
            element.addEventListener(name.slice(2), value as EventListener);
        } else if (value !== undefined && value !== false) {
            element.setAttribute(name, value === true ? "" : String(value));
        }
    }
    element.append(...children.filter((child) => child !== undefined));
    return element;
}

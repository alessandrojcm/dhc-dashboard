import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { expect } from "vitest";
import {
	escapeHtml,
	type IntakeEmailNode,
	measureIntakeEmail,
} from "./measure.js";

// Only documents inside Phoenix's closed vocabulary (`Dhc.Email.RichText`)
// with hrefs `URI.new/1` accepts, so every one is something Phoenix renders.
const text = gen.constantFrom(
	"Hi",
	" ",
	"",
	"a&b",
	"<x>",
	'"q"',
	"it's",
	"😀",
	"  \n",
	"\t",
);
const href = gen.constantFrom("https://a.ie/?x=1&y=2", "mailto:a@b.ie");
const mark = gen.oneOf(
	gen.constantFrom("bold", "italic", "underline", "strike").map((type) => ({
		type,
	})),
	href.map((h) => ({ type: "link", attrs: { href: h } })),
);
const marks = gen.array(mark, { maxLength: 2 });
const name = gen.constantFrom("firstName", "venue");

const inlineNode = gen.oneOf(
	gen.tuple(text, marks).map(
		([t, m]): IntakeEmailNode => ({
			type: "text",
			text: t,
			marks: m,
		}),
	),
	gen.constant<IntakeEmailNode>({ type: "hardBreak" }),
	gen.tuple(name, marks).map(
		([n, m]): IntakeEmailNode => ({
			type: "placeholder",
			attrs: { name: n },
			marks: m,
		}),
	),
);
const inlines = gen.array(inlineNode, { maxLength: 3 });

const paragraph = inlines.map(
	(content): IntakeEmailNode => ({ type: "paragraph", content }),
);
const block = gen.recursive<IntakeEmailNode>(
	gen.oneOf(
		paragraph,
		gen.tuple(gen.constantFrom(2, 3), inlines).map(([level, content]) => ({
			type: "heading",
			attrs: { level },
			content,
		})),
		gen.constant<IntakeEmailNode>({ type: "horizontalRule" }),
	),
	(self) =>
		gen.oneOf(
			gen
				.tuple(
					gen.constantFrom("bulletList", "orderedList"),
					gen.option(gen.int({ min: 0, max: 12 })),
					gen.array(gen.array(self, { minLength: 1, maxLength: 2 }), {
						minLength: 1,
						maxLength: 2,
					}),
				)
				.map(([type, start, items]) => {
					const list: IntakeEmailNode = {
						type,
						content: items.map((content) => ({ type: "listItem", content })),
					};
					if (start !== null) list.attrs = { start };
					return list;
				}),
			gen
				.array(self, { maxLength: 2 })
				.map((content) => ({ type: "blockquote", content })),
		),
	{ maxDepth: 3 },
);
const doc = gen
	.array(block, { minLength: 1, maxLength: 3 })
	.map((content): IntakeEmailNode => ({ type: "doc", content }));

const ALLOWED = ["firstName", "venue"] as const;

/**
 * Phoenix's rule (`render/2`): a body has text when its plain-text part is
 * not blank. Lists, quotes and rules always add a bullet, number, "> " or
 * "———"; a placeholder fills to its maximum; a link adds " (href)" when its
 * text is not the href itself.
 */
function phoenixHasText(nodes: IntakeEmailNode[] | undefined): boolean {
	return (nodes ?? []).some((node) => {
		switch (node.type) {
			case "bulletList":
			case "orderedList":
			case "blockquote":
			case "horizontalRule":
			case "placeholder":
				return true;
			case "text": {
				const value = node.text ?? "";
				const link = node.marks?.find((m) => m.type === "link");
				const plain =
					link && link.attrs?.href !== value
						? `${value} (${link.attrs?.href})`
						: value;
				return plain.trim() !== "";
			}
			default:
				return phoenixHasText(node.content);
		}
	});
}

propTest(
	"hasText agrees with Phoenix's blank plain-text rule",
	property(doc, (body) => {
		expect(measureIntakeEmail(body, ALLOWED).hasText).toBe(
			phoenixHasText(body.content),
		);
	}),
);

propTest(
	"no text reaches the HTML unescaped, and length is the UTF-16 length",
	property(doc, (body) => {
		const { html, length } = measureIntakeEmail(body, ALLOWED);
		expect(length).toBe(html.length);
		const stripped = html
			.replace(
				/<a href="[^"<>]*" target="_blank" rel="noopener noreferrer">|<\/a>/g,
				"",
			)
			.replace(/<\/?(p|h2|h3|ul|li|blockquote|strong|em|u|s)>/g, "")
			.replace(/<ol( start="\d+")?>|<\/ol>|<br>|<hr>/g, "");
		expect(stripped).not.toMatch(/[<>"']/);
	}),
);

propTest(
	"an ordered list writes start only when it is not 1, as Phoenix does",
	property(gen.int({ min: 0, max: 50 }), (start) => {
		const { html } = measureIntakeEmail(
			{
				type: "doc",
				content: [
					{
						type: "orderedList",
						attrs: { start },
						content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
					},
				],
			},
			ALLOWED,
		);
		expect(
			html.startsWith(start === 1 ? "<ol>" : `<ol start="${start}">`),
		).toBe(true);
	}),
);

propTest(
	"escapeHtml is reversible and leaves no markup characters",
	property(gen.string({ maxLength: 20 }), (raw) => {
		const escaped = escapeHtml(raw);
		expect(escaped).not.toMatch(/[<>"']/);
		expect(
			escaped
				.replaceAll("&lt;", "<")
				.replaceAll("&gt;", ">")
				.replaceAll("&quot;", '"')
				.replaceAll("&#39;", "'")
				.replaceAll("&amp;", "&"),
		).toBe(raw);
	}),
);

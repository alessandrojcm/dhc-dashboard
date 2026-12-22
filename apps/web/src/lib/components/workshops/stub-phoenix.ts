import { configureClient, getClient } from "@dhc/api-client";
import { beforeEach } from "vitest";

/**
 * Answers every Phoenix request of a browser test file locally and records
 * `METHOD /path`. Set `answer` in the test to choose the response.
 */
export function stubPhoenix() {
	const requests: string[] = [];
	const phoenix = {
		requests,
		answer: (): Response => Response.json({}),
	};

	beforeEach(() => {
		requests.length = 0;
		phoenix.answer = () => Response.json({});
		configureClient({ baseUrl: "/api", credentials: "include", retry: 0 });
		getClient().setConfig({
			kyOptions: {
				fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
					const request = new Request(input, init);
					phoenix.requests.push(
						`${request.method} ${new URL(request.url).pathname}`,
					);
					return phoenix.answer();
				},
			},
		});
	});

	return phoenix;
}

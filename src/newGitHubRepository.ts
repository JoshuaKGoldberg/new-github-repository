import { Octokit } from "octokit";
import { octokitFromAuth } from "octokit-from-auth";

import {
	NewGitHubRepositoryResult,
	NewGitHubRepositorySettings,
	RepoAccessibility,
	RepositoryLocator,
} from "./types.ts";

export async function newGitHubRepository(
	settings: NewGitHubRepositorySettings,
): Promise<NewGitHubRepositoryResult> {
	if ("private" in settings) {
		throw new Error(
			'The `private` setting has been replaced by `access`: "internal", "private", or "public".',
		);
	}

	const {
		access = "public",
		octokit = await octokitFromAuth(),
		template,
		...locator
	} = settings;

	const response = await createRepository(octokit, access, locator, template);

	// GitHub asynchronously initializes default repo metadata such as labels.
	// There's no built-in API to determine whether initialization is done,
	// but we can approximate that by polling for whether labels are created.
	// https://github.com/JoshuaKGoldberg/bingo/issues/243
	let knownLabelsLength = 0;

	// Labels aren't all created at once: GitHub populates them asynchronously.
	// We need to wait until the number of labels stops changing.
	// https://github.com/JoshuaKGoldberg/bingo/issues/251
	let matchedLabelsLength = false;

	// We limit retries case of GitHub slowness or an org with no default labels.
	// Initial testing on a fast network found the maximum needed to be ~20-25.
	for (let i = 0; i < 35; i += 1) {
		const { data: labels } = await octokit.request(
			"GET /repos/{owner}/{repo}/labels",
			{
				owner: locator.owner,
				repo: locator.repository,
			},
		);

		if (knownLabelsLength && labels.length === knownLabelsLength) {
			if (matchedLabelsLength) {
				break;
			}

			matchedLabelsLength = true;
			continue;
		}

		knownLabelsLength = labels.length;
		matchedLabelsLength = false;
	}

	return {
		data: response.data,
		initialized: matchedLabelsLength,
	};
}

async function createRepository(
	octokit: Octokit,
	access: RepoAccessibility,
	locator: RepositoryLocator,
	template: RepositoryLocator | undefined,
) {
	const isPrivate = access !== "public";

	if (template) {
		if (access === "internal" && (await isCurrentUser(octokit, locator))) {
			throw new Error(internalUserError);
		}

		const response = await octokit.rest.repos.createUsingTemplate({
			name: locator.repository,
			owner: locator.owner,
			private: isPrivate,
			template_owner: template.owner,
			template_repo: template.repository,
		});

		if (access !== "internal") {
			return response;
		}

		// The template API only takes a private boolean, so internal repositories
		// are created as private and then switched to internal.
		try {
			return await octokit.rest.repos.update({
				owner: locator.owner,
				repo: locator.repository,
				// @ts-expect-error -- GitHub Enterprise supports "internal", but the public OpenAPI types don't list it.
				visibility: access,
			});
		} catch (error) {
			throw new Error(
				`Created ${locator.owner}/${locator.repository} from a template as private, but could not then make it internal.`,
				{ cause: error },
			);
		}
	}

	if (await isCurrentUser(octokit, locator)) {
		if (access === "internal") {
			throw new Error(internalUserError);
		}

		return await octokit.rest.repos.createForAuthenticatedUser({
			name: locator.repository,
			private: isPrivate,
		});
	}

	return await octokit.rest.repos.createInOrg({
		name: locator.repository,
		org: locator.owner,
		// @ts-expect-error -- GitHub Enterprise supports "internal", but the public OpenAPI types don't list it.
		visibility: access,
	});
}

const internalUserError =
	"Internal repositories can only be created under organizations, not users.";

async function isCurrentUser(octokit: Octokit, locator: RepositoryLocator) {
	const currentUser = await octokit.rest.users.getAuthenticated();

	// GitHub logins are case-insensitive.
	return currentUser.data.login.toLowerCase() === locator.owner.toLowerCase();
}

import type * as OctokitTypes from "@octokit/openapi-types";

import { Octokit } from "octokit";

export interface NewGitHubRepositoryResult {
	/**
	 * Whether the repository seems to have finished being initialized by GitHub.
	 */
	data: OctokitRepositoryData;

	initialized: boolean;
}

export interface NewGitHubRepositorySettings extends RepositoryLocator {
	/**
	 * Who can see the repository (default: `"public"`).
	 */
	access?: RepoAccessibility;

	octokit?: Octokit;

	template?: RepositoryLocator;
}

export type OctokitRepositoryData =
	OctokitTypes.components["schemas"]["full-repository"];

/**
 * Who can see a repository:
 * - `"internal"`: members of the owning GitHub Enterprise (organizations only)
 * - `"private"`: the owner and explicitly invited collaborators or teams
 * - `"public"`: anyone on the internet
 */
export type RepoAccessibility = "internal" | "private" | "public";

export interface RepositoryLocator {
	owner: string;
	repository: string;
}

import { Octokit } from "octokit";
import { describe, expect, it, vi } from "vitest";

import { newGitHubRepository } from "./newGitHubRepository.ts";

const locator = { owner: "StubOwner", repository: "stub-repository" };

const mockCreateUsingTemplate = vi.fn();
const mockCreateInOrg = vi.fn();
const mockCreateForAuthenticatedUser = vi.fn();
const mockGetAuthenticated = vi.fn();
const mockRequest = vi.fn();
const mockUpdate = vi.fn();

const mockRepositoryResponse = {
	data: { created: true },
};

const createMockOctokit = () =>
	({
		request: mockRequest,
		rest: {
			repos: {
				createForAuthenticatedUser:
					mockCreateForAuthenticatedUser.mockResolvedValue(
						mockRepositoryResponse,
					),
				createInOrg: mockCreateInOrg.mockResolvedValue(mockRepositoryResponse),
				createUsingTemplate: mockCreateUsingTemplate.mockResolvedValue(
					mockRepositoryResponse,
				),
				update: mockUpdate,
			},
			users: {
				getAuthenticated: mockGetAuthenticated,
			},
		},
	}) as unknown as Octokit;

describe(newGitHubRepository, () => {
	it("creates using a template when one is provided", async () => {
		mockRequest.mockResolvedValue({ data: [{}] });

		const template = {
			owner: "JoshuaKGoldberg",
			repository: "create-typescript-app",
		};

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
			template,
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: true,
		});
		expect(mockCreateForAuthenticatedUser).not.toHaveBeenCalled();
		expect(mockCreateInOrg).not.toHaveBeenCalled();
		expect(mockCreateUsingTemplate).toHaveBeenCalledWith({
			name: locator.repository,
			owner: locator.owner,
			private: false,
			template_owner: template.owner,
			template_repo: template.repository,
		});
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it("creates under the user when the user is the owner", async () => {
		mockGetAuthenticated.mockResolvedValueOnce({
			data: {
				login: locator.owner,
			},
		});
		mockRequest.mockResolvedValue({ data: [{}] });

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: true,
		});
		expect(mockCreateForAuthenticatedUser).toHaveBeenCalledWith({
			name: locator.repository,
			private: false,
		});
		expect(mockCreateInOrg).not.toHaveBeenCalled();
		expect(mockCreateUsingTemplate).not.toHaveBeenCalled();
	});

	it("creates under an org when the user is not the owner", async () => {
		const login = "other-user";
		mockGetAuthenticated.mockResolvedValueOnce({ data: { login } });
		mockRequest.mockResolvedValue({ data: [{}] });

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: true,
		});
		expect(mockCreateForAuthenticatedUser).not.toHaveBeenCalled();
		expect(mockCreateInOrg).toHaveBeenCalledWith({
			name: locator.repository,
			org: locator.owner,
			visibility: "public",
		});
		expect(mockCreateUsingTemplate).not.toHaveBeenCalled();
	});

	it("creates a private repository using a template when access is private", async () => {
		mockRequest.mockResolvedValue({ data: [{}] });

		const template = {
			owner: "JoshuaKGoldberg",
			repository: "create-typescript-app",
		};

		await newGitHubRepository({
			...locator,
			access: "private",
			octokit: createMockOctokit(),
			template,
		});

		expect(mockCreateUsingTemplate).toHaveBeenCalledWith({
			name: locator.repository,
			owner: locator.owner,
			private: true,
			template_owner: template.owner,
			template_repo: template.repository,
		});
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it("creates a private repository using a template then switches it to internal when access is internal", async () => {
		mockRequest.mockResolvedValue({ data: [{}] });

		const template = {
			owner: "JoshuaKGoldberg",
			repository: "create-typescript-app",
		};

		await newGitHubRepository({
			...locator,
			access: "internal",
			octokit: createMockOctokit(),
			template,
		});

		expect(mockCreateUsingTemplate).toHaveBeenCalledWith({
			name: locator.repository,
			owner: locator.owner,
			private: true,
			template_owner: template.owner,
			template_repo: template.repository,
		});
		expect(mockUpdate).toHaveBeenCalledWith({
			owner: locator.owner,
			repo: locator.repository,
			visibility: "internal",
		});
	});

	it("creates a private repository under the user when access is private", async () => {
		mockGetAuthenticated.mockResolvedValueOnce({
			data: {
				login: locator.owner,
			},
		});
		mockRequest.mockResolvedValue({ data: [{}] });

		await newGitHubRepository({
			...locator,
			access: "private",
			octokit: createMockOctokit(),
		});

		expect(mockCreateForAuthenticatedUser).toHaveBeenCalledWith({
			name: locator.repository,
			private: true,
		});
	});

	it("throws an error without creating a repository when access is internal and the user is the owner", async () => {
		mockGetAuthenticated.mockResolvedValueOnce({
			data: {
				login: locator.owner,
			},
		});

		await expect(
			newGitHubRepository({
				...locator,
				access: "internal",
				octokit: createMockOctokit(),
			}),
		).rejects.toThrow(
			"Internal repositories can only be created under organizations, not users.",
		);

		expect(mockCreateForAuthenticatedUser).not.toHaveBeenCalled();
		expect(mockCreateInOrg).not.toHaveBeenCalled();
	});

	it.each(["internal", "private"] as const)(
		"creates a %s repository under an org when access is %s",
		async (access) => {
			mockGetAuthenticated.mockResolvedValueOnce({ data: { login: "other" } });
			mockRequest.mockResolvedValue({ data: [{}] });

			await newGitHubRepository({
				...locator,
				access,
				octokit: createMockOctokit(),
			});

			expect(mockCreateInOrg).toHaveBeenCalledWith({
				name: locator.repository,
				org: locator.owner,
				visibility: access,
			});
		},
	);

	it("resolves only after labels have the same length thrice in a row when the repository does not have labels for fewer than 35 calls", async () => {
		mockGetAuthenticated.mockResolvedValueOnce({ data: {} });
		mockRequest
			.mockResolvedValueOnce({ data: [] })
			.mockResolvedValueOnce({ data: [] })
			.mockResolvedValueOnce({ data: [{}] })
			.mockResolvedValueOnce({ data: [{}] })
			.mockResolvedValueOnce({ data: [{}] });

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: true,
		});
		expect(mockRequest).toHaveBeenCalledTimes(5);
	});

	it("resolves after 35 retries when the repository does not have labels for 35 calls", async () => {
		mockGetAuthenticated.mockResolvedValueOnce({ data: {} });
		mockRequest.mockResolvedValue({ data: [] });

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: false,
		});
		expect(mockRequest).toHaveBeenCalledTimes(35);
	});

	it("resolves after 35 retries when the repository labels keep increasing in count for 35 calls", async () => {
		let callCount = 0;

		mockGetAuthenticated.mockResolvedValueOnce({ data: {} });
		mockRequest.mockImplementation(() => {
			callCount += 1;
			return Promise.resolve({ data: new Array(callCount).map(() => ({})) });
		});

		const actual = await newGitHubRepository({
			...locator,
			octokit: createMockOctokit(),
		});

		expect(actual).toEqual({
			data: mockRepositoryResponse.data,
			initialized: false,
		});
		expect(mockRequest).toHaveBeenCalledTimes(35);
	});
});

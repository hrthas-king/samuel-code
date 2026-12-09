import { EnvironmentId } from "@samuel/contracts";
import { Link } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { ArrowLeftIcon, ChevronRightIcon, FolderIcon, LayersIcon, PlusIcon } from "lucide-react";

import { openCommandPalette } from "../../commandPaletteBus";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { ProjectActionsSettings } from "./ProjectActionsSettings";
import { scopeProjectSettingsGroup } from "./ProjectSettingsPanel.logic";
import { ProjectSettingsPanel } from "./ProjectSettingsPanel";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingsPageContainer } from "./settingsLayout";
import {
  ALL_ENVIRONMENTS_VALUE,
  ALL_PROJECTS_VALUE,
  projectScopeMenuGroups,
  selectEnvironmentAxis,
  selectProjectAxis,
  settingsScopeProjectMachines,
} from "./settingsScopeAxis";

function AddProjectButton() {
  return (
    <Button size="sm" onClick={() => openCommandPalette({ open: "add-project" })}>
      <PlusIcon aria-hidden />
      <T>Add project</T>
    </Button>
  );
}

function ImportProjectsLink() {
  const gt = useGT();
  const { environment } = useSettingsScope();
  if (!environment) return null;
  return (
    <Button
      size="sm-multiline"
      variant="outline"
      className="max-w-full"
      render={<Link to="/welcome" hash={`projects:${environment.environmentId}`} />}
    >
      <span className="min-w-0 text-start">
        {gt`Import projects and their threads`}
        <span className="block truncate text-xs text-muted-foreground">{environment.label}</span>
      </span>
    </Button>
  );
}

function ProjectCards({ projects }: { projects: readonly SidebarProjectSnapshot[] }) {
  const gt = useGT();
  const { environments, search, selectScope } = useSettingsScope();
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => {
        const checkoutCount = project.memberProjects.length;
        return (
          <li key={project.projectKey} className="min-w-0">
            <button
              type="button"
              aria-label={gt`Manage ${{ project: project.displayName }}`}
              className="flex h-full w-full cursor-pointer flex-col gap-3 rounded-xl border border-border/75 bg-card p-4 text-start shadow-(--shadow-card) transition-colors hover:border-border focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              onClick={() => selectScope(selectProjectAxis(search, project.projectKey))}
            >
              <span className="flex min-w-0 items-center gap-3">
                <ProjectFavicon
                  project={project}
                  monogramTitle={project.displayName}
                  className="size-9"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {project.displayName}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {project.workspaceRoot}
                  </span>
                </span>
              </span>
              <span className="flex min-w-0 flex-wrap gap-1.5">
                {settingsScopeProjectMachines(project, environments).map((machine) => (
                  <Badge key={machine} variant="secondary" className="min-w-0 max-w-full">
                    <span className="truncate">{machine}</span>
                  </Badge>
                ))}
              </span>
              <span className="mt-auto flex flex-wrap items-center gap-2">
                {checkoutCount > 1 ? (
                  <span className="text-xs text-muted-foreground">
                    {gt`${plural(
                      { count: checkoutCount },
                      {
                        one: part`${{ count: checkoutCount }} checkout`,
                        other: part`${{ count: checkoutCount }} checkouts`,
                      },
                    )}`}
                  </span>
                ) : null}
                <span className="ms-auto flex items-center gap-1 text-xs font-medium">
                  <T context="verb, opens project settings">Manage</T>
                  <ChevronRightIcon aria-hidden className="size-3.5 rtl:rotate-180" />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ProjectsOverview() {
  const gt = useGT();
  const { search, groups } = useSettingsScope();
  const { machine } = search;
  const scopedGroups = projectScopeMenuGroups(groups, search);
  const projects = machine
    ? scopedGroups.map((group) =>
        scopeProjectSettingsGroup(
          group,
          group.memberProjects.filter((member) => member.environmentId === machine),
        ),
      )
    : scopedGroups;
  const activeProjects = projects.filter((project) => !project.archived);
  const archivedProjects = projects.filter((project) => project.archived);
  const projectCount = activeProjects.length;

  return (
    <SettingsPageContainer width="expanded">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              <T>Projects</T>
            </h2>
            <p className="text-xs text-muted-foreground">
              {gt`${plural(
                { count: projectCount },
                {
                  one: part`${{ count: projectCount }} project`,
                  other: part`${{ count: projectCount }} projects`,
                },
              )}`}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <ImportProjectsLink />
            {projectCount > 0 ? <AddProjectButton /> : null}
          </div>
        </div>
        {projectCount > 0 ? (
          <ProjectCards projects={activeProjects} />
        ) : (
          <div className="rounded-xl border border-border/75 bg-card shadow-(--shadow-card)">
            <Empty size="compact">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>
                  <T>No projects yet</T>
                </EmptyTitle>
              </EmptyHeader>
              <AddProjectButton />
            </Empty>
          </div>
        )}
        {archivedProjects.length > 0 ? (
          <Collapsible>
            <CollapsibleTrigger
              render={<Button size="sm" variant="ghost-muted" className="group" />}
            >
              <ChevronRightIcon
                aria-hidden
                className="group-data-panel-open:rotate-90 rtl:rotate-180"
              />
              <T>Archived projects</T>
            </CollapsibleTrigger>
            <CollapsiblePanel animate={false} className="mt-2">
              <div className="p-1">
                <ProjectCards projects={archivedProjects} />
              </div>
            </CollapsiblePanel>
          </Collapsible>
        ) : null}
      </section>
      <ProjectActionsSettings />
    </SettingsPageContainer>
  );
}

export function ProjectsSettings() {
  const { search: value, scope, selectScope } = useSettingsScope();
  const unavailable =
    scope.kind === "unavailable" ? (
      <SettingsPageContainer>
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{scope.message}</p>
          {value.machine || value.checkout ? (
            <Button
              variant="outline"
              size="xs"
              onClick={() => selectScope(selectEnvironmentAxis(value, ALL_ENVIRONMENTS_VALUE))}
            >
              <LayersIcon />
              <T>Show all environments</T>
            </Button>
          ) : null}
        </div>
      </SettingsPageContainer>
    ) : null;
  // Keep the panel mounted so it can follow members when regrouping changes the project key.
  const projectScope =
    scope.kind === "project" ||
    scope.kind === "checkout" ||
    (scope.kind === "unavailable" &&
      (scope.reason === "project-missing" || scope.reason === "checkout-missing"));
  if (value.project && projectScope) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-4xl shrink-0 flex-wrap items-center justify-between gap-2 px-5 pt-2 sm:px-6">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => selectScope(selectProjectAxis(value, ALL_PROJECTS_VALUE))}
          >
            <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
            <T>All projects</T>
          </Button>
          <ImportProjectsLink />
        </div>
        <ProjectSettingsPanel
          projectKey={value.project}
          environmentId={value.machine ? EnvironmentId.make(value.machine) : null}
          checkoutKey={value.checkout ?? null}
          unavailable={unavailable}
        />
      </div>
    );
  }
  return unavailable ?? <ProjectsOverview />;
}

import { useLocation, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  BotIcon,
  ChartNoAxesColumnIcon,
  CheckIcon,
  ChevronDownIcon,
  NetworkIcon,
} from "lucide-react";
import { memo } from "react";

import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { IssueGlyph } from "../issue/issuePresentation";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "../ui/sidebar";

function matchesRoutePrefix(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

export const SidebarTopNav = memo(function SidebarTopNav() {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const pathname = useLocation({ select: (location) => location.pathname });
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();

  const isPullRequestsActive = matchesRoutePrefix(pathname, "/pull-requests");
  const isIssuesActive = matchesRoutePrefix(pathname, "/issues");
  const isBotsActive = matchesRoutePrefix(pathname, "/bots");
  const isSwarmActive = matchesRoutePrefix(pathname, "/swarm");
  const isAgentsActive = isBotsActive || isSwarmActive;
  const isUsageActive = matchesRoutePrefix(pathname, "/usage");

  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  const handlePullRequestsClick = () => {
    closeMobileSidebar();
    void navigate({
      to: "/pull-requests",
      search: readPullRequestListPreferences(),
    });
  };

  const handleIssuesClick = () => {
    closeMobileSidebar();
    void navigate({
      to: "/issues",
      search: readIssueListPreferences(),
    });
  };

  const handleBotsClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/bots" });
  };

  const handleSwarmClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/swarm", search: {} });
  };

  const handleUsageClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/usage" });
  };

  return (
    <nav aria-label={gt`Workspace navigation`} className="border-b border-sidebar-border/60 pb-2">
      <SidebarMenu>
        {pullRequestsSupported ? (
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={isPullRequestsActive}
              aria-current={isPullRequestsActive ? "page" : undefined}
              onClick={handlePullRequestsClick}
            >
              <PullRequestGlyph.pullRequest />
              <span>{gt`Pull requests`}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ) : null}
        {issuesSupported ? (
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={isIssuesActive}
              aria-current={isIssuesActive ? "page" : undefined}
              onClick={handleIssuesClick}
            >
              <IssueGlyph.issue />
              <span>{gt({ context: "sidebar link to the list of issues" })`Issues`}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ) : null}
        <SidebarMenuItem>
          <Menu>
            <MenuTrigger render={<SidebarMenuButton isActive={isAgentsActive} />}>
              <BotIcon />
              <span className="min-w-0 flex-1 truncate">{gt`Agents`}</span>
              <ChevronDownIcon
                aria-hidden
                className="ms-auto size-3.5 shrink-0 opacity-65 transition-transform in-data-popup-open:rotate-180"
              />
            </MenuTrigger>
            <MenuPopup
              align="start"
              side="bottom"
              sideOffset={4}
              className="w-[min(16rem,var(--available-width))]"
            >
              <MenuItem aria-current={isBotsActive ? "page" : undefined} onClick={handleBotsClick}>
                <BotIcon className="mt-0.5 shrink-0 self-start" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium text-foreground">{gt`Bots`}</span>
                  <span className="text-xs text-muted-foreground">
                    {gt`Autonomous workspace agents`}
                  </span>
                </span>
                {isBotsActive ? (
                  <CheckIcon aria-hidden className="ms-auto size-3.5 shrink-0" />
                ) : null}
              </MenuItem>
              <MenuItem
                aria-current={isSwarmActive ? "page" : undefined}
                onClick={handleSwarmClick}
              >
                <NetworkIcon className="mt-0.5 shrink-0 self-start" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium text-foreground">{gt`Swarm`}</span>
                  <span className="text-xs text-muted-foreground">
                    {gt`Multi-agent collaboration`}
                  </span>
                </span>
                {isSwarmActive ? (
                  <CheckIcon aria-hidden className="ms-auto size-3.5 shrink-0" />
                ) : null}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton
            isActive={isUsageActive}
            aria-current={isUsageActive ? "page" : undefined}
            onClick={handleUsageClick}
          >
            <ChartNoAxesColumnIcon />
            <span>{gt`Usage`}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </nav>
  );
});

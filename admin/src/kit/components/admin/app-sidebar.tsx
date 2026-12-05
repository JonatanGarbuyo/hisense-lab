import { createElement, useEffect, useState } from "react";
import {
  useCanAccess,
  useCreatePath,
  useGetResourceLabel,
  useHasDashboard,
  useResourceDefinitions,
  useTranslate,
  LinkBase,
  useMatch,
} from "ra-core";
import { useLocation } from "react-router";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChevronDown,
  ChevronRight,
  House,
  List,
  ScrollText,
  Settings,
  Shell,
  ShieldCheck,
  Users,
} from "lucide-react";

/**
 * Navigation sidebar displaying menu items, allowing users to navigate between different sections of the application.
 *
 * The sidebar can collapse to an icon-only view and renders as a collapsible drawer on mobile devices.
 * It automatically includes links to the dashboard (if defined) and all list views defined in Resource components.
 *
 * Included in the default Layout component
 *
 * @see {@link https://marmelab.com/shadcn-admin-kit/docs/appsidebar AppSidebar documentation}
 * @see {@link https://ui.shadcn.com/docs/components/sidebar shadcn/ui Sidebar component}
 * @see layout.tsx
 */
export function AppSidebar() {
  const hasDashboard = useHasDashboard();
  const resources = useResourceDefinitions();
  const { openMobile, setOpenMobile } = useSidebar();
  const settingsMatch = useMatch({ path: "/settings/password-policy", end: true });
  const handleClick = () => {
    if (openMobile) {
      setOpenMobile(false);
    }
  };
  return (
    <Sidebar variant="floating" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<LinkBase to="/" />}
              className="data-[slot=sidebar-menu-button]:!p-1.5"
            >
              <Shell className="!size-5" />
              <span className="text-base font-semibold">User Service</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {hasDashboard ? (
                <DashboardMenuItem onClick={handleClick} />
              ) : null}
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<LinkBase to="/settings/password-policy" onClick={handleClick} />}
                  isActive={!!settingsMatch}
                >
                  <Settings />
                  Política de contraseñas
                </SidebarMenuButton>
              </SidebarMenuItem>
              {Object.keys(resources)
                .filter((name) => resources[name]?.hasList)
                .map((name) => (
                  <ResourceMenuItem
                    key={name}
                    name={name}
                    onClick={handleClick}
                  />
                ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter />
    </Sidebar>
  );
}

/**
 * Menu item for the dashboard link in the sidebar.
 *
 * This component renders a sidebar menu item that links to the dashboard page.
 * It displays as active when the user is on the dashboard route.
 *
 * @example
 * <DashboardMenuItem onClick={handleClick} />
 */
export const DashboardMenuItem = ({ onClick }: { onClick?: () => void }) => {
  const translate = useTranslate();
  const label = translate("ra.page.dashboard", {
    _: "Dashboard",
  });
  const match = useMatch({ path: "/", end: true });
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<LinkBase to="/" onClick={onClick} />}
        isActive={!!match}
      >
        <House />
        {label}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

/**
 * Menu item for a resource link in the sidebar.
 *
 * This component renders a sidebar menu item that links to a resource's list view.
 * It checks permissions using canAccess and displays as active when the user is viewing that resource.
 * The component icon and label are derived from the resource definition.
 *
 * @example
 * <ResourceMenuItem key={name} name="posts" onClick={handleClick} />
 */
export const ResourceMenuItem = ({
  name,
  onClick,
}: {
  name: string;
  onClick?: () => void;
}) => {
  const { canAccess, isPending } = useCanAccess({
    resource: name,
    action: "list",
  });
  const resources = useResourceDefinitions();
  const getResourceLabel = useGetResourceLabel();
  const createPath = useCreatePath();
  const to = createPath({
    resource: name,
    type: "list",
  });
  const match = useMatch({ path: to, end: false });
  const listMatch = useMatch({ path: to, end: true });
  const location = useLocation();
  const deletionInboxMatch = useMatch({ path: "/users/deletion-requests", end: true });
  const administratorInvitationsMatch = useMatch({
    path: "/administrators/invitations",
    end: true,
  });
  const isUsersResource = name === "users";
  const isAdministratorsResource = name === "administrators";
  const hasSubmenu = isUsersResource || isAdministratorsResource;
  const submenuId = isUsersResource ? "users-submenu" : "administrators-submenu";
  const isResourceRouteActive = match !== null;
  const submenuOpenRoute = isResourceRouteActive ||
    (isUsersResource && deletionInboxMatch !== null) ||
    (isAdministratorsResource && administratorInvitationsMatch !== null);
  const [submenuOpen, setSubmenuOpen] = useState(submenuOpenRoute);
  useEffect(() => {
    setSubmenuOpen(submenuOpenRoute);
  }, [location.pathname, submenuOpenRoute]);

  if (isPending) {
    return <Skeleton className="h-8 w-full" />;
  }

  if (!resources || !resources[name] || !canAccess) return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        {...(hasSubmenu
          ? {
              type: "button" as const,
              "aria-expanded": submenuOpen,
              "aria-controls": submenuId,
              onClick: () => setSubmenuOpen((open) => !open),
            }
          : {
              render: <LinkBase to={to} state={{ _scrollToTop: true }} onClick={onClick} />,
            })}
        isActive={isResourceRouteActive}
      >
        {name === "users" ? (
          <Users data-admin-nav-icon="users" aria-hidden="true" />
        ) : name === "administrators" ? (
          <ShieldCheck data-admin-nav-icon="administrators" aria-hidden="true" />
        ) : name === "audit" ? (
          <ScrollText data-admin-nav-icon="audit" aria-hidden="true" />
        ) : resources[name].icon ? (
          createElement(resources[name].icon)
        ) : (
          <List />
        )}
        <span className="min-w-0 flex-1 truncate">{getResourceLabel(name, 2)}</span>
        {hasSubmenu ? (
          submenuOpen ? (
            <ChevronDown
              data-admin-nav-chevron="true"
              className="group-data-[collapsible=icon]:hidden"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              data-admin-nav-chevron="true"
              className="group-data-[collapsible=icon]:hidden"
              aria-hidden="true"
            />
          )
        ) : null}
      </SidebarMenuButton>
      {hasSubmenu ? (
        <SidebarMenuSub
          id={submenuId}
          className={submenuOpen ? "group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:left-full group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:z-50 group-data-[collapsible=icon]:ml-2 group-data-[collapsible=icon]:w-56 group-data-[collapsible=icon]:rounded-md group-data-[collapsible=icon]:border group-data-[collapsible=icon]:bg-sidebar group-data-[collapsible=icon]:p-2 group-data-[collapsible=icon]:shadow-md" : "hidden"}
        >
          <SidebarMenuSubItem>
            <SidebarMenuSubButton
              className="h-auto min-h-8 items-start overflow-visible whitespace-normal break-words py-1 leading-5"
              render={<LinkBase to={to} state={{ _scrollToTop: true }} onClick={onClick} />}
              isActive={isResourceRouteActive}
              aria-current={listMatch ? "page" : undefined}
            >
              {isUsersResource ? "Listado de usuarios" : "Listado de administradores"}
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
          <SidebarMenuSubItem>
            <SidebarMenuSubButton
              className="h-auto min-h-8 items-start overflow-visible whitespace-normal break-words py-1 leading-5"
              render={
                <LinkBase
                  to={isUsersResource ? "/users/deletion-requests" : "/administrators/invitations"}
                  onClick={onClick}
                />
              }
              isActive={isUsersResource ? !!deletionInboxMatch : !!administratorInvitationsMatch}
              aria-current={
                isUsersResource
                  ? deletionInboxMatch
                    ? "page"
                    : undefined
                  : administratorInvitationsMatch
                    ? "page"
                    : undefined
              }
            >
              {isUsersResource ? "Solicitudes de eliminación" : "Invitaciones"}
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        </SidebarMenuSub>
      ) : null}
    </SidebarMenuItem>
  );
};

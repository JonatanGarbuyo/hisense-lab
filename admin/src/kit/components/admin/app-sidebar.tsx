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
  SidebarMenuAction,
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
  const location = useLocation();
  const deletionInboxMatch = useMatch({ path: "/users/deletion-requests", end: true });
  const isAdministratorInvitationsActive = location.pathname.endsWith(
    "/administrators/invitations",
  );
  const isDeletionInboxActive = !!deletionInboxMatch;
  const [usersSubmenuOpen, setUsersSubmenuOpen] = useState(isDeletionInboxActive);
  const [administratorsSubmenuOpen, setAdministratorsSubmenuOpen] = useState(
    isAdministratorInvitationsActive,
  );
  useEffect(() => {
    setUsersSubmenuOpen(isDeletionInboxActive);
  }, [isDeletionInboxActive]);
  useEffect(() => {
    setAdministratorsSubmenuOpen(isAdministratorInvitationsActive);
  }, [isAdministratorInvitationsActive]);

  if (isPending) {
    return <Skeleton className="h-8 w-full" />;
  }

  if (!resources || !resources[name] || !canAccess) return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={
          <LinkBase to={to} state={{ _scrollToTop: true }} onClick={onClick} />
        }
        isActive={!!match}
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
        {getResourceLabel(name, 2)}
      </SidebarMenuButton>
      {name === "users" ? (
        <>
          <SidebarMenuAction
            type="button"
            aria-label={`${usersSubmenuOpen ? "Cerrar" : "Abrir"} subsección de Usuarios`}
            aria-expanded={usersSubmenuOpen}
            aria-controls="users-deletion-submenu"
            onClick={() => setUsersSubmenuOpen((open) => !open)}
          >
            {usersSubmenuOpen ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          </SidebarMenuAction>
          <SidebarMenuSub
            id="users-deletion-submenu"
            className={usersSubmenuOpen ? undefined : "hidden"}
          >
            <SidebarMenuSubItem>
              <SidebarMenuSubButton
                className="h-auto min-h-7 items-start overflow-visible whitespace-normal break-words py-1 leading-5"
                render={<LinkBase to="/users/deletion-requests" onClick={onClick} />}
                isActive={!!deletionInboxMatch}
                aria-current={deletionInboxMatch ? "page" : undefined}
              >
                Solicitudes de eliminación
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          </SidebarMenuSub>
        </>
      ) : null}
      {name === "administrators" ? (
        <>
          <SidebarMenuAction
            type="button"
            aria-label={`${administratorsSubmenuOpen ? "Cerrar" : "Abrir"} subsección de Administradores`}
            aria-expanded={administratorsSubmenuOpen}
            aria-controls="administrator-invitations-submenu"
            onClick={() => setAdministratorsSubmenuOpen((open) => !open)}
          >
            {administratorsSubmenuOpen ? (
              <ChevronDown aria-hidden="true" />
            ) : (
              <ChevronRight aria-hidden="true" />
            )}
          </SidebarMenuAction>
          <SidebarMenuSub
            id="administrator-invitations-submenu"
            className={administratorsSubmenuOpen ? undefined : "hidden"}
          >
            <SidebarMenuSubItem>
              <SidebarMenuSubButton
                className="h-auto min-h-7 items-start overflow-visible whitespace-normal break-words py-1 leading-5"
                render={<LinkBase to="/administrators/invitations" onClick={onClick} />}
                isActive={isAdministratorInvitationsActive}
                aria-current={isAdministratorInvitationsActive ? "page" : undefined}
              >
                Invitaciones
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          </SidebarMenuSub>
        </>
      ) : null}
    </SidebarMenuItem>
  );
};

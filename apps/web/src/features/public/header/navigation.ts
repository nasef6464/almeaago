import { pathCardVisible } from '../../../shared/pathCardVisibility';
import type {HomepageSettings} from '../../presentation/homepage-types';
export type HeaderPath=import('../../../shared/pathCardVisibility').PathCardVisibilitySource&{id:string;name:string;parentPathId?:string;isActive?:boolean;showInNavbar?:boolean;settings?:{showMockExamCard?:boolean;[key:string]:unknown}};
export type HeaderLevel={id:string;pathId:string;name:string};
export type HeaderSubject={id:string;pathId:string;levelId?:string|null;name:string;icon?:string;color?:string};
export type HeaderNavigationInput={homepageSettings?:Partial<HomepageSettings>|null;paths:HeaderPath[];levels:HeaderLevel[];subjects:HeaderSubject[];user?:{role?:string}|null;scope:{navigationPathVisible:(path:{id:string})=>boolean}};
export type HeaderNavSubjectChild={id:string;label:string;link:string;icon?:string;color?:string;isChild?:boolean};
export type HeaderNavGroupChild={id:string;label:string;link:string;isGroup:true;levelId:string;pathId:string;subjects:HeaderNavSubjectChild[]};
export type HeaderNavDividerChild={isDivider:true};
export type HeaderNavLeafChild={id:string;label:string;link:string;icon?:string;color?:string;iconName?:string;isMockExam?:boolean;isPackage?:boolean};
export type HeaderNavChild=HeaderNavGroupChild|HeaderNavDividerChild|HeaderNavLeafChild;
export type HeaderNavItem={id:string;label:string;link?:string;iconName?:string;children?:HeaderNavChild[]};
// Reuse the original menu construction; authorization remains in Go services.
export function buildHeaderNavigation({homepageSettings,paths,levels,subjects,user,scope}:HeaderNavigationInput):HeaderNavItem[]{
 const text={main:'الرئيسية',blog:'المدونة',offersPrefix:'عروض وباقات'};
    const navSettings = homepageSettings?.navigation || {};
    const navItems = navSettings.items || [];
    const getNavItem = (id: string) => navItems.find((item) => item.id === id);
    const isNavVisible = (id: string) => getNavItem(id)?.visible !== false;
    const getNavLabel = (id: string, fallback: string) => getNavItem(id)?.label?.trim() || fallback;
    const getNavOrder = (id: string, fallback: number) => Number(getNavItem(id)?.order ?? fallback);
    const menu: HeaderNavItem[] = [];

    if (isNavVisible('home')) {
      menu.push({ id: 'home', label: getNavLabel('home', text.main), link: '/', iconName: 'home' });
    }

    const canSeeHiddenPaths = ['admin', 'teacher', 'supervisor'].includes(user?.role || '');
    const activePaths = paths.filter(
      (path) =>
        (canSeeHiddenPaths || path.isActive !== false) &&
        scope.navigationPathVisible(path) &&
        path.showInNavbar !== false &&
        typeof path.id === 'string' &&
        path.id.trim().length > 0 &&
        typeof path.name === 'string' &&
        path.name.trim().length > 0
    );
    const topLevelPaths = activePaths.filter((path) => !path.parentPathId);
    const childPaths = activePaths.filter((path) => path.parentPathId);

    if (navSettings.showAutoPaths !== false) {
      topLevelPaths.forEach((path) => {
        const pathChildren: HeaderNavChild[] = [];
        const menuNode: HeaderNavItem = {
          id: path.id,
          label: path.name,
          link: `/category/${path.id}`,
          iconName: 'book',
          children: pathChildren,
        };

        const showSubjects = pathCardVisible(path, 'showSubjectCards');
        const hasUnderlyingChildren=levels.some(l=>l.pathId===path.id)||subjects.some(s=>s.pathId===path.id)||childPaths.some(child=>child.parentPathId===path.id);
        const cardEnabled=(flag:'showMockExamCard'|'showPackageCard')=>pathCardVisible(path,flag)&&(hasUnderlyingChildren||path[flag]===true||path.settings?.[flag]===true);
        const pathLevels = levels.filter((level) => showSubjects && level.pathId === path.id);
        const pathSubjects = subjects.filter((subject) => showSubjects && subject.pathId === path.id);

        if (pathLevels.length > 0) {
          pathLevels.forEach((level) => {
            const levelSubjects = pathSubjects.filter((subject) => subject.levelId === level.id);
            pathChildren.push({
              id: level.id,
              label: level.name,
              link: `/category/${path.id}?level=${level.id}`,
              isGroup: true,
              levelId: level.id,
              pathId: path.id,
              subjects: levelSubjects.map((subject) => ({
                id: subject.id,
                label: subject.name,
                link: `/category/${path.id}?level=${level.id}&subject=${subject.id}`,
                icon: subject.icon,
                color: subject.color,
                isChild: true,
              })),
            });
          });

          const unassignedSubjects = pathSubjects.filter(
            (subject) => !subject.levelId || !pathLevels.some((l) => l.id === subject.levelId)
          );
          if (unassignedSubjects.length > 0) {
            unassignedSubjects.forEach((subject) => {
              pathChildren.push({
                id: subject.id,
                label: subject.name,
                link: `/category/${path.id}?subject=${subject.id}`,
                icon: subject.icon,
                color: subject.color,
              });
            });
          }
        } else {
          pathSubjects.forEach((subject) => {
            pathChildren.push({
              id: subject.id,
              label: subject.name,
              link: `/category/${path.id}?subject=${subject.id}`,
              icon: subject.icon,
              color: subject.color,
            });
          });
        }

        const subPaths = childPaths.filter((childPath) => childPath.parentPathId === path.id);
        if (subPaths.length > 0 && pathChildren.length > 0) {
          pathChildren.push({ isDivider: true });
        }

        subPaths.forEach((subPath) => {
          pathChildren.push({
            id: subPath.id,
            label: subPath.name,
            link: `/category/${subPath.id}`,
          });
        });

        if (cardEnabled('showMockExamCard') || cardEnabled('showPackageCard')) {
          if (pathChildren.length > 0) {
            pathChildren.push({ isDivider: true });
          }

          if (cardEnabled('showMockExamCard')) pathChildren.push({
            id: `${path.id}_mock_exams`,
            label: `اختبارات محاكية ${path.name}`,
            link: `/category/${path.id}?tab=mock-exams`,
            iconName: 'award',
            isMockExam: true,
          });

          if (cardEnabled('showPackageCard')) pathChildren.push({
            id: `${path.id}_packages`,
            label: `${text.offersPrefix} ${path.name}`,
            link: `/category/${path.id}?tab=packages`,
            iconName: 'gift',
            isPackage: true,
          });
        }
        if (!pathChildren.length) delete menuNode.children;

        menu.push(menuNode);
      });
    }

    const mockExamPaths = topLevelPaths.filter((path) => pathCardVisible(path, 'showMockExamCard'));

    if (isNavVisible('mock-exams') && mockExamPaths.length > 0) {
      menu.push({
        id: 'mock-exams',
        label: getNavLabel('mock-exams', 'اختبارات محاكية'),
        link: '/mock-exams',
        iconName: 'award',
        children: mockExamPaths.map((path) => ({
          id: `mock-${path.id}`,
          label: path.name,
          link: `/category/${path.id}?tab=mock-exams`,
        })),
      });
    }

    const moreChildren: HeaderNavLeafChild[] = [];
    if (isNavVisible('schools')) {
      moreChildren.push({ id: 'schools', label: getNavLabel('schools', 'شراكة المدارس'), link: '/for-schools', iconName: 'building' });
    }
    if (isNavVisible('blog')) {
      moreChildren.push({ id: 'blog', label: getNavLabel('blog', text.blog), link: '/blog', iconName: 'layout-grid' });
    }

    if (moreChildren.length > 0) {
      menu.push({
        id: 'more',
        label: navSettings.moreLabel?.trim() || 'أخرى',
        link: moreChildren.length === 1 ? moreChildren[0]?.link : '#',
        iconName: 'layout-grid',
        children: moreChildren,
      });
    }

    return menu.sort((a, b) => getNavOrder(a.id, a.id === 'more' ? 100 : 50) - getNavOrder(b.id, b.id === 'more' ? 100 : 50));
}

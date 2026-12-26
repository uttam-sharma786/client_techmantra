import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'verify/:code',
    loadComponent: () => import('./pages/verify/verify.component').then(m => m.VerifyComponent),
    data: { title: 'Certificate Verification' }
  },
  {
    path: '',
    loadComponent: () => import('./layout/layout.component').then(m => m.LayoutComponent),
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent),
        data: { title: 'Home' }
      },

      {
        path: 'courses',
        children: [
          {
            path: '',
            loadComponent: () => import('./pages/courses/courses-list/courses-list.component').then(m => m.CoursesListComponent),
            data: { title: 'Courses' }
          },
          {
            path: ':slug',
            loadComponent: () => import('./pages/courses/course-detail/course-detail.component').then(m => m.CourseDetailComponent),
            data: { title: 'Course Details' }
          }
        ]
      },
      {
        path: 'training',
        loadComponent: () => import('./pages/courses/courses-list/courses-list.component').then(m => m.CoursesListComponent),
        data: { title: 'Training Programs', categoryFilter: 'training' }
      },
      {
        path: 'services',
        children: [
          {
            path: '',
            loadComponent: () => import('./pages/services/services-list/services-list.component').then(m => m.ServicesListComponent),
            data: { title: 'Services' }
          },
          {
            path: ':slug',
            loadComponent: () => import('./pages/services/service-detail/service-detail.component').then(m => m.ServiceDetailComponent),
            data: { title: 'Service Details' }
          }
        ]
      },
      {
        path: 'blog',
        children: [
          {
            path: '',
            loadComponent: () => import('./pages/blog/blog-list/blog-list.component').then(m => m.BlogListComponent),
            data: { title: 'Blog' }
          },
          {
            path: ':slug',
            loadComponent: () => import('./pages/blog/blog-detail/blog-detail.component').then(m => m.BlogDetailComponent),
            data: { title: 'Blog Post' }
          }
        ]
      },
      {
        path: 'contact',
        loadComponent: () => import('./pages/contact/contact.component').then(m => m.ContactComponent),
        data: { title: 'Contact Us' }
      },
      {
        path: 'career',
        loadComponent: () => import('./pages/career/career.component').then(m => m.CareerComponent),
        data: { title: 'Career' }
      },
      {
        path: 'workshops',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/workshops/workshops-list/workshops-list.component').then(
                (m) => m.WorkshopsListComponent
              ),
            data: { title: 'Workshops' },
          },
          {
            path: ':slug',
            loadComponent: () =>
              import('./pages/workshops/workshop-detail/workshop-detail.component').then(
                (m) => m.WorkshopDetailComponent
              ),
            data: { title: 'Workshop' },
          },
        ],
      },
      {
        path: 'gallery',
        loadComponent: () => import('./pages/gallery/gallery.component').then(m => m.GalleryComponent),
        data: { title: 'Gallery' }
      },
      {
        path: 'faq',
        loadComponent: () => import('./pages/faq/faq.component').then(m => m.FaqComponent),
        data: { title: 'FAQ' }
      },
      {
        path: 'testimonials',
        loadComponent: () => import('./pages/testimonials/testimonials.component').then(m => m.TestimonialsComponent),
        data: { title: 'Testimonials' }
      },
      {
        path: 'registration',
        loadComponent: () => import('./pages/registration/registration.component').then(m => m.RegistrationComponent),
        data: { title: 'Register' }
      },
      {
        path: 'industry',
        children: [
          {
            path: '',
            redirectTo: '/',
            pathMatch: 'full'
          },
          {
            path: ':slug',
            loadComponent: () =>
              import('./pages/industry/industry-detail.component').then(
                (m) => m.IndustryDetailComponent
              ),
            data: { title: 'Industry Collaboration' }
          }
        ]
      },
      {
        path: 'pages/:slug',
        loadComponent: () => import('./pages/page-detail/page-detail').then(m => m.PageDetail),
        data: { title: 'Page' }
      },
     
      {
        path: 'apply',
        redirectTo: 'registration',
        pathMatch: 'full'
      },
      {
        path: '404',
        loadComponent: () => import('./pages/not-found/not-found.component').then(m => m.NotFoundComponent),
        data: { title: '404 - Page Not Found' }
      },
      {
        path: '**',
        loadComponent: () => import('./pages/not-found/not-found.component').then(m => m.NotFoundComponent),
        data: { title: '404 - Page Not Found' }
      }
    ]
  }
];

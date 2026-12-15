import { Component, AfterViewInit } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-home',
  imports: [],
  templateUrl: './home.html',
  styleUrls: ['./home.scss'],
})
export class Home implements AfterViewInit {
  mobileMenuOpen = false;

  get auctions() {
    const today = new Date();
    const dateForOffset = (offset: number) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const formatDate = (date: Date) =>
      new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(date);

    return [
      { name: 'Coastal Premier League', offset: 0, place: 'Mangaluru, Karnataka' },
      { name: 'Northside Corporate Cup', offset: 3, place: 'Bengaluru, Karnataka' },
      { name: 'City Strikers League', offset: 8, place: 'Mysuru, Karnataka' },
    ].map(({ name, offset, place }) => {
      const date = dateForOffset(offset);
      const isToday = date.getTime() === dateForOffset(0).getTime();

      return {
        name,
        place,
        date: formatDate(date),
        status: isToday ? 'Live' : 'Upcoming',
      };
    });
  }

  constructor(private router: Router) {}

  ngAfterViewInit() {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
          }
        });
      },
      { threshold: 0.15 }
    );

    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
  }

  goToLogin() {
    this.router.navigate(['/login']);
  }

  goToSignup() {
    this.router.navigate(['/signup']);
  }

  scrollTo(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    this.mobileMenuOpen = false;
  }

  toggleMenu() {
    this.mobileMenuOpen = !this.mobileMenuOpen;
  }
}

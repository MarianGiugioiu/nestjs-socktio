import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateBookmarkDto, EditBookmarkDto } from './dto';

@Injectable()
export class BookmarkService {
  constructor(private prisma: PrismaService) {}

  getBookmarks(userId: number) {
    return this.prisma.bookmark.findMany({
      where: {
        userId
      }
    })
  }

  getBookmarkById(userId: number, bookmakId: number) {
    return this.prisma.bookmark.findFirst({
      where: {
        id: bookmakId,
        userId
      }
    })
  }

  async createBookmark(userId: number, dto: CreateBookmarkDto) {
    const bookmark = await this.prisma.bookmark.create({
      data: {
        userId,
        ...dto
      }
    })
    return bookmark;
  }

  async edtitBookmarkById(userId: number, bookmakId: number, dto: EditBookmarkDto) {
    const bookmark = await this.prisma.bookmark.findUnique({
      where: {
        id: bookmakId
      }
    })
    if (!bookmark || bookmark.userId !== userId) {
      throw new ForbiddenException('Access to resource denied')
    }

    return this.prisma.bookmark.update({
      where: {
        id: bookmakId
      },
      data: {
        ...dto
      }
    })
  }

  async deleteBookmarkById(userId: number, bookmakId: number) {
    const bookmark = await this.prisma.bookmark.findUnique({
      where: {
        id: bookmakId
      }
    })
    if (!bookmark || bookmark.userId !== userId) {
      throw new ForbiddenException('Access to resource denied')
    }

    await this.prisma.bookmark.delete({
      where: {
        id: bookmakId
      }
    })
  }
}
